import {bootstrap} from './auth.mjs';
import {stopDb} from './db.mjs';
const required=['BOOTSTRAP_EMAIL','BOOTSTRAP_PASSWORD','BOOTSTRAP_NAME','BOOTSTRAP_WORKSPACE','BOOTSTRAP_KIND','DATABASE_URL'];
for(const name of required){if(!process.env[name])throw new Error('Falta variable de entorno '+name)}
try{
 const result=await bootstrap({mail:process.env.BOOTSTRAP_EMAIL.trim().toLowerCase(),password:process.env.BOOTSTRAP_PASSWORD,name:process.env.BOOTSTRAP_NAME,workspaceName:process.env.BOOTSTRAP_WORKSPACE,kind:process.env.BOOTSTRAP_KIND});
 console.log('Espacio educativo inicial creado:',result.workspaceId);
}finally{await stopDb()}
