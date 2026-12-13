import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { getDatabase } from '../db/dbSetup';
import { validateBackupPayload } from './backupValidation';
import { mergeBackupIntoDatabase } from './backupRestore';

const BACKUP_VERSION=1;
const TABLES=['company_settings','leads','customers','sales','payments','invoices'];

const fileNameFromPath=path=>String(path||'').split('/').pop()||'file';

const readFileAsset=async path=>{
  if(!path)return null;
  try{
    const info=await FileSystem.getInfoAsync(path);
    if(!info.exists)return null;
    const ext=String(path).split('.').pop()?.toLowerCase();
    const mimeType=ext==='pdf'?'application/pdf':ext==='jpg'||ext==='jpeg'?'image/jpeg':ext==='png'?'image/png':ext==='webp'?'image/webp':'application/octet-stream';
    return {
      originalPath:path,
      name:fileNameFromPath(path),
      mimeType,
      base64:await FileSystem.readAsStringAsync(path,{encoding:FileSystem.EncodingType.Base64})
    };
  }catch{return null}
};

const addAsset=async(assets,path)=>{
  if(!path||assets.some(x=>x.originalPath===path))return;
  const asset=await readFileAsset(path);
  if(asset)assets.push(asset);
};

const buildBackup=async()=>{
  const db=await getDatabase();
  const data={};
  for(const table of TABLES)data[table]=await db.getAllAsync('SELECT * FROM '+table);
  const assets=[];
  const company=data.company_settings?.[0];
  await addAsset(assets,company?.logo_uri);
  await addAsset(assets,company?.signature_uri);
  for(const row of data.payments||[])await addAsset(assets,row.screenshot_uri);
  for(const row of data.invoices||[]){
    await addAsset(assets,row.pdf_path);
    await addAsset(assets,row.file_path);
  }
  return {
    format:'VF_CRM_BACKUP',
    backup_version:BACKUP_VERSION,
    schema_version:Number((await db.getFirstAsync('PRAGMA user_version'))?.user_version||0),
    created_at:new Date().toISOString(),
    tables:data,
    files:assets
  };
};

const writeBackupFile=async(payload,prefix='VF_CRM_Backup_')=>{
  const dir=FileSystem.documentDirectory+'backups/';
  await FileSystem.makeDirectoryAsync(dir,{intermediates:true});
  const uri=dir+prefix+new Date().toISOString().replace(/[:.]/g,'-')+'.vfbackup';
  await FileSystem.writeAsStringAsync(uri,JSON.stringify(payload),{encoding:FileSystem.EncodingType.UTF8});
  return uri;
};

const saveToDownloads=async(uri)=>{
  const saf=FileSystem.StorageAccessFramework;
  let permission;
  try{
    permission=await saf.requestDirectoryPermissionsAsync(saf.getUriForDirectoryInRoot('Download'));
  }catch{
    permission=await saf.requestDirectoryPermissionsAsync();
  }
  if(!permission.granted)return false;
  const name=fileNameFromPath(uri);
  const target=await saf.createFileAsync(permission.directoryUri,name,'application/octet-stream');
  const base64=await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.Base64});
  await FileSystem.writeAsStringAsync(target,base64,{encoding:FileSystem.EncodingType.Base64});
  return true;
};

const restoreAsset=async(asset,index)=>{
  const dir=FileSystem.documentDirectory+'restored/';
  await FileSystem.makeDirectoryAsync(dir,{intermediates:true});
  const safe=String(asset.name||'file').replace(/[^a-zA-Z0-9._-]/g,'_');
  const target=dir+Date.now()+'_'+index+'_'+safe;
  await FileSystem.writeAsStringAsync(target,asset.base64,{encoding:FileSystem.EncodingType.Base64});
  return target;
};

export const exportCRMBackup=async()=>{
  const payload=await buildBackup();
  const uri=await writeBackupFile(payload);
  const saved=await saveToDownloads(uri);
  return {saved,uri,counts:Object.fromEntries(TABLES.map(table=>[table,payload.tables[table]?.length||0]))};
};

export const importCRMBackup=async()=>{
  const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:true});
  if(result.canceled)return {canceled:true};
  const uri=result.assets?.[0]?.uri;
  if(!uri)throw new Error('Backup file could not be read.');
  const raw=await FileSystem.readAsStringAsync(uri,{encoding:FileSystem.EncodingType.UTF8});
  const payload=JSON.parse(raw);
  validateBackupPayload(payload);
  const safetyUri=await writeBackupFile(await buildBackup(),'VF_CRM_Safety_');
  await mergeBackupIntoDatabase(payload, { db: await getDatabase(), restoreAsset });
  return {canceled:false,safetyUri};
};
