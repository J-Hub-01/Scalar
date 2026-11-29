export const RESERVED = new Set(['name','roll','total','average','rank','empty','absent','next']);
export const norm = value => String(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase();
export function emptyClass() { return { columns: [{id:'roll',name:'Roll',kind:'roll'},{id:'name',name:'Name',kind:'name'}], students:[], selectedColumnId:null, nextColumnId:1, nextStudentId:1, nextRoll:1 }; }
export const cloneClass = data => structuredClone(data);
export function validateName(name, used = [], student = false) {
  const value = String(name).trim().replace(/\s+/g,' ');
  if (!value) return 'Name is required.';
  if (RESERVED.has(norm(value))) return `“${value}” is reserved.`;
  if (student && /[\d,]/.test(value)) return 'Student names cannot contain digits or commas.';
  if (used.some(item => norm(item) === norm(value))) return `“${value}” already exists.`;
  return null;
}
export function validateMaximum(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : null;
}
export function addStudent(data, name, roll) {
  const error = validateName(name,data.students.map(s=>s.name),true);
  if (error) throw new Error(error);
  const chosen = roll === undefined || roll === '' ? data.nextRoll : Number(roll);
  if (!Number.isSafeInteger(chosen) || chosen < 1) throw new Error('Roll must be a positive whole number.');
  if (data.students.some(s=>s.roll===chosen)) throw new Error(`Roll ${chosen} already exists.`);
  data.students.push({id:data.nextStudentId++,roll:chosen,name:name.trim().replace(/\s+/g,' '),cells:{}});
  data.nextRoll = Math.max(data.nextRoll,chosen+1);
  return data.students.at(-1);
}
export function addColumn(data,name,kind,max) {
  const error = ['total','average','rank'].includes(kind) && norm(name)===kind ? (data.columns.some(c=>norm(c.name)===kind)?`“${name}” already exists.`:null) : validateName(name,data.columns.map(c=>c.name));
  if (error) throw new Error(error);
  if (data.columns.length >= 30) throw new Error('A class can have at most 30 columns.');
  if (['total','average','rank'].includes(kind) && data.columns.some(c=>c.kind===kind)) throw new Error(`A ${kind} column already exists.`);
  const column = {id:`c${data.nextColumnId++}`,name:name.trim().replace(/\s+/g,' '),kind};
  if (kind==='subject') { const n=validateMaximum(max); if (n===null) throw new Error('Maximum must be above 0 and at most 1000.'); column.max=n; }
  data.columns.push(column);
  if (kind==='subject') data.selectedColumnId=column.id;
  return column;
}
export function valueFor(student,column) { return column.kind==='roll' ? String(student.roll) : column.kind==='name' ? student.name : student.cells[column.id] ?? ''; }
export function setCell(data,studentId,columnId,value) {
  const student=data.students.find(s=>s.id===studentId), column=data.columns.find(c=>c.id===columnId);
  if (!student||!column) throw new Error('Cell does not exist.');
  if (['total','average','rank'].includes(column.kind)) throw new Error('Calculated cells are read-only.');
  if (column.kind==='roll') {
    const n=Number(value); if(!Number.isSafeInteger(n)||n<1) throw new Error('Roll must be a positive whole number.');
    if(data.students.some(s=>s.id!==student.id&&s.roll===n)) throw new Error(`Roll ${n} already exists.`);
    student.roll=n; data.nextRoll=Math.max(data.nextRoll,n+1); return;
  }
  if(column.kind==='name') { const error=validateName(value,data.students.filter(s=>s.id!==student.id).map(s=>s.name),true); if(error) throw new Error(error); student.name=String(value).trim().replace(/\s+/g,' '); return; }
  if(column.kind==='subject') { if(value!==''&&value!=='Absent'&&(!/^(?:\d+)(?:\.\d{1,2})?$/.test(String(value))||Number(value)>column.max)) throw new Error(`Mark must be 0 to ${column.max}, with up to 2 decimals, or Absent.`); }
  student.cells[column.id]=String(value);
}
export function subjectColumns(data) { return data.columns.filter(c=>c.kind==='subject'); }
export function calculated(data) {
  const subjects=subjectColumns(data); const scores=new Map();
  for(const student of data.students){
    const values=subjects.map(c=>student.cells[c.id]??'');
    const complete=subjects.length>0&&values.every(v=>v!==''&&v!=='Absent');
    const total=complete?values.reduce((sum,v)=>sum+Number(v),0):null;
    scores.set(student.id,{total,average:complete?Math.round(total/subjects.length*100)/100:null});
  }
  const ranked=[...data.students].filter(s=>scores.get(s.id).total!==null).sort((a,b)=>scores.get(b.id).total-scores.get(a.id).total);
  ranked.forEach((student,index)=>{const total=scores.get(student.id).total; scores.get(student.id).rank=index&&scores.get(ranked[index-1].id).total===total?scores.get(ranked[index-1].id).rank:index+1;});
  return scores;
}
export function displayValue(data,student,column,scores=calculated(data)) {
  if (!['total','average','rank'].includes(column.kind)) return valueFor(student,column);
  if (!subjectColumns(data).length) return '—';
  const item=scores.get(student.id);
  if(item.total===null) return column.kind==='rank'?'—':'Incomplete';
  return String(item[column.kind]);
}
export function subjectSummary(data) {
  return subjectColumns(data).map(column=>{
    const values=data.students.map(s=>s.cells[column.id]).filter(v=>v!==undefined&&v!==''&&v!=='Absent').map(Number);
    return {column:column.name,highest:values.length?Math.max(...values):null,lowest:values.length?Math.min(...values):null,average:values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length*100)/100:null};
  });
}
