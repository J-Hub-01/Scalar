import { addColumn, addRow, emptyTable } from './model.js';

export function exampleTable() {
  const data = emptyTable();
  const roll = addColumn(data, 'Roll No', 'id');
  data.columns.splice(1, 0, data.columns.pop());
  addColumn(data, 'Maths', 'number', 20);
  addColumn(data, 'Science', 'number', 20);
  const students = [
    ['E25543', 'Om Mehta'], ['E25544', 'Neha Das'], ['E25545', 'Aman Shah'],
    ['E25546', 'Tara Rao'], ['E25547', 'Riya Sen']
  ];
  for (const [id, name] of students) addRow(data, { name, [roll.id]: id });
  return data;
}
