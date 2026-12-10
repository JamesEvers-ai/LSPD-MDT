import {db,rpc} from './supabase.js';
import {authz,text,recordError} from './api-access.js';
import {rankRows,clearAuthCaches} from './auth.js';
import {baseOrganizations,organizations,divisionAssignments,validatePrimary,directScopes,primaryFor} from './organization-hierarchy.js';

export async function personnelAssistantDispatch(method,args,env,token){
 if(!['getPersonnelAssistant','applyPersonnelAssistant'].includes(method))return undefined;
 const au=await authz(env,token);
 if(!au.master)throw recordError('Personalverwaltungsassistenten sind ausschließlich für Master verfügbar.',403);
 const uid=text(args[1]);if(!uid||uid===String(au.user.id))throw recordError('Bitte einen anderen Mitarbeiter auswählen.',400);
 if(method==='getPersonnelAssistant'){
  const [users,people,ranks,patrol,terminations]=await Promise.all([
   db(env,'users',{query:{select:'id,name,rank,player_id,active,approved',id:`eq.${uid}`,limit:'1'}}),
   db(env,'personnel',{query:{select:'service_number,department,unit,primary_division,call_sign,entry_date,personnel_status',user_id:`eq.${uid}`,limit:'1'}}),rankRows(env),
   db(env,'patrol_members',{query:{select:'patrol_id',user_id:`eq.${uid}`,limit:'1'}}),
   db(env,'personnel_terminations',{query:{select:'id',user_id:`eq.${uid}`,limit:'1'}})
  ]);
  const u=users?.[0];if(!u)throw recordError('Mitarbeiter nicht gefunden.',404);const p=people?.[0]||{};
  const expected={rank:text(u.rank),active:u.active===true,approved:u.approved===true,player_id:text(u.player_id),service_number:text(p.service_number),department:text(p.department),unit:text(p.unit),primary_division:text(p.primary_division),call_sign:text(p.call_sign),entry_date:text(p.entry_date),personnel_status:text(p.personnel_status)};
  return {name:u.name,expected,onDuty:!!patrol?.length,terminated:(!u.active&&!!terminations?.length)||p.personnel_status==='Ausgeschieden',ranks:(ranks||[]).map(r=>({id:r.id,name:r.name,level:r.level,active:r.active!==false})),organizations,divisionAssignments};
 }
 const d=args[2]||{},operation=text(d.operation),expected=d.expected;
 if(!['hire','promotion','transfer'].includes(operation)||!expected||typeof expected!=='object'||Array.isArray(expected))throw recordError('Ungültiger Vorgang. Bitte neu laden.');
 const department=text(d.department),unit=text(d.unit),primary=validatePrimary({primary_division:text(d.primaryDivision)}),callSign=text(d.callSign),reason=text(d.reason),rankId=text(d.rankId),playerId=text(d.playerId).replace(/^0+/,'');
 if(!rankId||!reason||reason.length>1000||callSign.length>80||!callSign)throw recordError('Rang, Callsign und Begründung sind erforderlich (max. 1.000 Zeichen Begründung).');
 if(operation!=="promotion"&&((department&&!organizations.includes(department))||(unit&&!baseOrganizations.includes(unit)&&!organizations.includes(unit))))throw recordError('Unbekannte Organisationseinheit.');
 if(operation==='transfer'&&!department)throw recordError('Bitte eine Abteilung auswählen.');
 if((operation==='hire'||operation==='transfer')&&department&&!directScopes({department,unit,primary_division:primary}).length)throw recordError('Bitte die Central-/Northern-Zuordnung eindeutig hinterlegen.');
 if(!/^[1-9][0-9]{0,14}$/.test(playerId))throw recordError('Bitte eine gültige Spieler-ID angeben.');
 const entryDate=text(d.entryDate),oldDate=text(d.oldIssuedOn),requested=text(d.requestedNumber);
 if(entryDate&&!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)||oldDate&&!/^\d{4}-\d{2}-\d{2}$/.test(oldDate)||requested&&!/^\d{1,5}$/.test(requested))throw recordError('Ungültiges Datum oder Dienstnummer.');
 const result=await rpc(env,'lspd_personnel_assistant_v81',{p_actor:au.user.id,p_user:uid,p_operation:operation,p_expected:expected,p_data:{department,unit,primary_division:primary,call_sign:callSign,reason,rank_id:rankId,player_id:playerId,entry_date:entryDate,old_issued_on:oldDate,requested_number:requested}});
 clearAuthCaches();return {...result,rootDivision:primaryFor({department:result.department,unit:result.unit,primary_division:result.primaryDivision})};
}
