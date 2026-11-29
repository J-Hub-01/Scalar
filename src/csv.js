import {emptyClass,addStudent,addColumn,valueFor,displayValue,calculated,norm} from './model.js';
const dangerous = /^[\s\u0000-\u001f]*[=+@\-]/;
export function csvCell(value){const text=String(value??'');const safe=dangerous.test(text)?`'${text}`:text;return `"${safe.replaceAll('"','""')}"`;}
export function exportCsv(data){const scores=calculated(data);const rows=[data.columns.map(c=>c.name),...data.students.map(s=>data.columns.map(c=>['total','average','rank'].includes(c.kind)?displayValue(data,s,c,scores):valueFor(s,c)))];return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
export function parseCsv(text){const input=String(text).replace(/^\uFEFF/,'');const rows=[];let row=[],cell='',quoted=false,afterQuote=false;
  for(let i=0;i<input.length;i++){const ch=input[i];if(quoted){if(ch==='"'){if(input[i+1]==='"'){cell+='"';i++;}else{quoted=false;afterQuote=true;}}else cell+=ch;}
  else if(afterQuote){if(ch===','){row.push(cell);cell='';afterQuote=false;}else if(ch==='\r'||ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';afterQuote=false;if(ch==='\r'&&input[i+1]==='\n')i++;}else if(ch!==' '&&ch!=='\t')throw new Error(`Malformed CSV near character ${i+1}.`);}
  else if(ch==='"'){if(cell)throw new Error(`Malformed CSV near character ${i+1}.`);quoted=true;}
  else if(ch===','){row.push(cell);cell='';}else if(ch==='\r'||ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';if(ch==='\r'&&input[i+1]==='\n')i++;}else cell+=ch;}
  if(quoted)throw new Error('Malformed CSV: unclosed quote.');if(cell!==''||row.length){row.push(cell);rows.push(row);}return rows;
}
export function importCsv(text){const rows=parseCsv(text);if(!rows.length)throw new Error('CSV is empty.');const headers=rows[0].map(h=>h.trim());if(headers.length>30)throw new Error('CSV has more than 30 columns.');if(new Set(headers.map(norm)).size!==headers.length)throw new Error('CSV has duplicate column names.');const nameIndex=headers.findIndex(h=>['name','student name'].includes(norm(h)));if(nameIndex<0)throw new Error('CSV needs a Name or Student Name column.');const rollIndex=headers.findIndex(h=>['roll','roll no','roll number'].includes(norm(h)));const data=emptyClass();const ignored=[];const mapping=[];
  for(let i=0;i<headers.length;i++){if(i===nameIndex||i===rollIndex)continue;const h=headers[i];if(['total','average','rank'].includes(norm(h))){ignored.push(h);continue;}const column=addColumn(data,h,'text');mapping.push([i,column.id]);}
  if(rows.length-1>500)throw new Error('CSV has more than 500 students.');
  for(let i=1;i<rows.length;i++){const row=rows[i];if(row.length!==headers.length)throw new Error(`CSV row ${i+1} has ${row.length} cells; expected ${headers.length}.`);const student=addStudent(data,row[nameIndex],rollIndex<0?undefined:row[rollIndex]);for(const [index,id] of mapping)student.cells[id]=row[index];}
  return {data,ignored};
}
