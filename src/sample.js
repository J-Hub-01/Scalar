import {emptyClass,addStudent,addColumn} from './model.js';
export const SAMPLE_NAMES=['Aman Sharma','Raj Verma','Priya Nair','Sneha Patil','Sneha Patel','Mohammed Khan','Ananya Iyer','Kabir Mehta','Aisha Qureshi','Rohan Gupta','Meera Joshi','Arjun Singh','Diya Shah','Vikram Rao','Zoya Ali','Nikhil Das','Tara Sen','Farhan Sheikh','Ishita Bose','Dev Malhotra'];
export function sampleClass(){const data=emptyClass();for(const name of SAMPLE_NAMES)addStudent(data,name);addColumn(data,'Maths','subject',20);return data;}
