import { createCanvas } from '@napi-rs/canvas';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
const W=1242,H=1656, canvas=createCanvas(W,H),c=canvas.getContext('2d');
const bg='#153F36',cream='#F3F1E7',lime='#DBF384',light='#A8BEB3',ink='#183B32';
function text(s,x,y,size,weight=400,color=cream,font='Microsoft YaHei'){c.fillStyle=color;c.font=`${weight} ${size}px "${font}"`;c.textBaseline='top';c.fillText(s,x,y);}
function rect(x,y,w,h,color,r=0){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
function line(x,y,x2,y2,color,width=1){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.lineWidth=width;c.strokeStyle=color;c.stroke();}
function circle(x,y,r,color,width=1){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
rect(0,0,W,H,bg);
// A restrained printed-paper grain, not a generated background.
let seed=74013;for(let i=0;i<60000;i++){seed=(seed*1664525+1013904223)>>>0;const x=seed%W;seed=(seed*1664525+1013904223)>>>0;const y=seed%H;c.fillStyle=i%2?'rgba(255,255,255,.025)':'rgba(0,0,0,.035)';c.fillRect(x,y,1,1);}
line(76,126,1166,126,'#56786A');
text('胡说AI',76,66,34,700);text('日常 AI · 判断力练习',811,77,24,400,light);
text('01',76,182,24,500,lime);line(132,199,196,199,lime,1);text('信息核实',217,182,25,400,light);
text('AI说得肯定，',68,276,117,700);
text('就能信吗',68,420,139,700);text('？',759,403,172,400,lime,'SimSun');
line(78,615,1138,615,'#56786A');
text('肯定的语气，不等于可靠的依据。',80,655,37,400,cream);
text('用一个虚构例子，练习把回答追溯到证据。',80,719,27,400,light);
// Editorial exhibit: two intentionally offset documents, with a source cue.
c.save();c.translate(594,1110);c.rotate(-.055);
c.shadowColor='rgba(0,0,0,.22)';c.shadowBlur=45;c.shadowOffsetY=20;rect(-431,-262,862,524,'#719481',8);c.shadowColor='transparent';
rect(-410,-278,862,524,cream,8);
text('EXHIBIT 01',-370,-237,18,600,'#6C8073');text('一条回答，三种内容',-370,-195,42,700,ink);
line(-370,-126,410,-126,'#CED4C7');
text('示例回答 · 教学虚构',-370,-99,21,500,'#778377');
rect(-375,-48,763,56,'#E2E9D7',3);text('所有员工每月可报销1000元学习费用',-361,-37,31,500,ink);
text('所以你这次买课应该能报，',-361,29,30,400,ink);
text('建议先付款再申请。',-361,87,30,400,ink);
line(-370,156,410,156,'#CED4C7');
text('事实性说法',-370,181,21,600,ink);text('推断',-56,181,21,600,ink);text('建议',202,181,21,600,ink);
c.restore();
// A verification marker sits outside the exhibit, creating depth without clip art.
c.save();c.translate(1020,1260);c.rotate(.12);rect(-105,-73,210,146,lime,2);line(-77,-43,77,-43,'#96AD59');text('先查依据',-78,-21,32,700,ink);text('再作判断',-78,24,25,500,ink);c.restore();
// Three-step signature along the baseline.
const cols=[['01','拆说法'],['02','找原文'],['03','逐项核对']];
for(let i=0;i<3;i++){const x=80+i*370;line(x,1410,x+324,1410,'#56786A');text(cols[i][0],x,1444,20,500,lime);text(cols[i][1],x+54,1435,31,500,cream);}
line(76,1540,1166,1540,'#56786A');text('AI 使用笔记',80,1575,20,400,light);text('来源意识 / 证据核实',501,1575,20,400,light);text('01 — 06',1055,1572,22,500,lime);
const output=path.resolve('tests/artifacts/artwork-review/cover-editorial.png');
await writeFile(output,await canvas.encode('png'));console.log(output);
