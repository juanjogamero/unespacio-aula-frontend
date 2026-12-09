import pg from 'pg';
import {readFile} from 'node:fs/promises';
const {Pool}=pg;
let pool;
export function db(){
 if(!pool){
  if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL es obligatorio');
  pool=new Pool({connectionString:process.env.DATABASE_URL,max:10,connectionTimeoutMillis:10000});
 }
 return pool;
}
export async function inTransaction(fn){
 const client=await db().connect();
 try{
  await client.query('BEGIN');
  const result=await fn(client);
  await client.query('COMMIT');
  return result;
 }catch(error){await client.query('ROLLBACK');throw error}finally{client.release()}
}
export async function migrate(){
 const sql=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
 await db().query(sql);
}
export async function stopDb(){if(pool){await pool.end();pool=undefined}}
if(process.argv[1]&&process.argv[1].endsWith('/db.mjs')){
 await migrate();
 console.log('Migración del esquema completada.');
 await stopDb();
}
