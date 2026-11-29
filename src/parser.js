import {norm} from './model.js';
const ONES={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19};
const TENS={twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const SOUNDS=new Set(['to','too','for','won','ate']);
export function parseMark(raw,max=1000) {
  const text=norm(raw).replace(/[.!?]+$/,'').trim();
  if(text==='empty') return {kind:'empty'};
  if(text==='absent') return {kind:'value',value:'Absent'};
  if(SOUNDS.has(text)) return {error:`Heard “${raw.trim()}”; sound-alike number words are not accepted.`};
  let n;
  if(/^\d+(?:\.\d{1,2})?$/.test(text)) n=Number(text);
  else {
    const words=text.replace(/-/g,' ').split(/\s+/);
    if(words.some(w=>SOUNDS.has(w))) return {error:`Heard “${raw.trim()}”; sound-alike number words are not accepted.`};
    const point=words.indexOf('point');
    const whole=point<0?words:words.slice(0,point);
    if(!whole.length&&point<0) return {error:`“${raw.trim()}” is not one mark.`};
    const small=parts=>{if(!parts.length)return 0;if(parts.length===1)return ONES[parts[0]]??TENS[parts[0]];if(parts.length===2&&TENS[parts[0]]!==undefined&&ONES[parts[1]]>0&&ONES[parts[1]]<10)return TENS[parts[0]]+ONES[parts[1]];return undefined;};
    let base;
    if(whole.length===2&&ONES[whole[0]]>0&&ONES[whole[0]]<10&&whole[1]==='thousand')base=ONES[whole[0]]*1000;
    else if(whole.length>=2&&ONES[whole[0]]>0&&ONES[whole[0]]<10&&whole[1]==='hundred'){const rest=whole.slice(2).filter(w=>w!=='and');const remainder=small(rest);base=remainder===undefined?undefined:ONES[whole[0]]*100+remainder;}
    else base=small(whole);
    if(base===undefined) return {error:`“${raw.trim()}” is not a valid number.`};
    if(point>=0){const digits=words.slice(point+1);if(!digits.length||digits.length>2||digits.some(w=>ONES[w]===undefined||ONES[w]>9))return {error:`“${raw.trim()}” needs one or two decimal digits.`};base+=Number(`0.${digits.map(w=>ONES[w]).join('')}`);}
    n=base;
  }
  if(n===undefined||n<0||n>max) return {error:`“${raw.trim()}” must be from 0 to ${max}.`};
  return {kind:'value',value:String(n)};
}
export function splitNames(text) { return text.split(/\s*(?:,|\n|\band\b|\bnext\b)\s*/i).map(s=>s.trim()).filter(Boolean); }
export function parseCommand(raw) {
  const text=String(raw).replace(/^\uFEFF/,'').trim().replace(/[.!?।]+$/,'').trim();
  if(!text) return {type:'invalid',error:'Enter a command.'};
  let m;
  if(/^undo$/i.test(text))return {type:'undo'};
  if(/^help$/i.test(text))return {type:'help'};
  if(/^add\s+students\s+(.+)$/is.test(text))return {type:'addStudents',names:splitNames(text.replace(/^add\s+students\s+/i,''))};
  if((m=text.match(/^rename\s+student\s+(.+?)\s+to\s+(.+)$/i)))return {type:'renameStudent',student:m[1],name:m[2]};
  if((m=text.match(/^(?:add\s+subject|create\s+column)\s+(.+?)(?:\s+out\s+of\s+(.+))?$/i)))return {type:'addSubject',name:m[1],max:m[2]};
  if((m=text.match(/^add\s+(?:text|normal)\s+column\s+(.+)$/i)))return {type:'addText',name:m[1]};
  if((m=text.match(/^add\s+(total|average|rank)\s+column$/i)))return {type:'addCalculated',kind:m[1].toLowerCase()};
  if((m=text.match(/^select\s+column\s+(.+)$/i)))return {type:'select',column:m[1]};
  if((m=text.match(/^who\s+is\s+missing\s+in\s+(.+)$/i)))return {type:'missing',column:m[1]};
  if((m=text.match(/^read\s+column\s+(.+)$/i)))return {type:'readColumn',column:m[1]};
  if((m=text.match(/^change\s+(.+?)\s+to\s+(.+)$/i)))return {type:'change',target:m[1],value:m[2]};
  if((m=text.match(/^row\s+(.+)$/i)))return {type:'row',body:m[1]};
  if((m=text.match(/^fill\s+(.+)$/i)))return {type:'fill',body:m[1]};
  if(/^(?:delete|remove|clear|erase|edit|update|replace)\b/i.test(text))return {type:'invalid',error:'Command not understood. Try Help.'};
  if(/^roll\s+/i.test(text))return {type:'nameEntry',body:text};
  return {type:'maybeNameEntry',body:text};
}
