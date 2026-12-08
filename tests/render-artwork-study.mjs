import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const out = path.resolve('tests/artifacts/artwork-review');
await mkdir(out,{recursive:true});
const font='"Microsoft YaHei"';
const W=1242,H=1656, ink='#25272B',paper='#FAF8F2',accent='#DB5834',muted='#73736F',line='#DDDAD1';
const canvas=()=>{const image=createCanvas(W,H), c=image.getContext('2d');c.fillStyle=paper;c.fillRect(0,0,W,H);return [image,c];};
function text(c,str,x,y,size=32,weight=400,color=ink){c.font=`${weight} ${size}px ${font}`;c.fillStyle=color;c.textBaseline='top';c.fillText(str,x,y);}
function wrap(c,str,x,y,width,size=34,lineHeight=56,weight=400,color=ink){c.font=`${weight} ${size}px ${font}`;let row='',yy=y;for(const ch of str){if(ch==='\n'||c.measureText(row+ch).width>width){text(c,row,x,yy,size,weight,color);yy+=lineHeight;row=ch==='\n'?'':ch;}else row+=ch;}if(row){text(c,row,x,yy,size,weight,color);yy+=lineHeight;}return yy;}
function box(c,x,y,w,h,r,fill){c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();}
function header(c,section){box(c,76,66,12,40,4,accent);text(c,'胡说AI',108,62,32,700);text(c,section,914,71,23,500,muted);c.fillStyle=line;c.fillRect(76,132,1090,1);}
function footer(c,index){c.fillStyle=line;c.fillRect(76,1534,1090,1);text(c,'AI 使用笔记',76,1564,22,400,muted);text(c,index+' / 06',1065,1561,24,600,ink);}
{
const [image,c]=canvas();header(c,'信息核实指南');
box(c,76,195,190,46,23,'#F2E6DB');text(c,'别急着照做',102,203,24,600,accent);
text(c,'AI说得肯定，',70,294,116,700);
text(c,'就能信吗？',70,444,142,700);
c.fillStyle=accent;c.fillRect(80,624,760,13);
wrap(c,'回答写得像回事，数字和规定也可能错。',80,693,1040,38,62,400);
text(c,'跟着一个虚构例子练',80,780,30,500,muted);
const steps=[['01','拆说法'],['02','找原文'],['03','逐条对照']];
for(let i=0;i<3;i++){const x=80+i*365;box(c,x,852,340,82,12,'#F0EEE7');text(c,steps[i][0],x+22,876,25,700,accent);text(c,steps[i][1],x+77,872,31,600);}
const raw=await loadImage(path.join(out,'cover-raw.png'));
c.save();c.beginPath();c.roundRect(76,1002,1090,448,24);c.clip();c.drawImage(raw,0,376,1536,648,76,1002,1090,460);c.restore();
footer(c,'01');await writeFile(path.join(out,'cover-redesign.png'),await image.encode('png'));
}
{
const [image,c]=canvas();header(c,'核实方法 · 第一步');
text(c,'先拆开',76,196,96,700);text(c,'事实、推断、建议',76,322,75,700);
text(c,'同一段回答里，可能混着三种不同的内容。',80,438,30,400,muted);
box(c,76,516,1090,294,22,'#EFEBE2');box(c,102,540,390,48,24,'#FAF8F2');text(c,'教学虚构 · 不对应真实公司',123,551,23,600,accent);
wrap(c,'示例回答：示例公司所有员工每月可报销1000元学习费用，所以你这次买课应该能报，建议先付款再申请。',108,619,1020,34,55);
const cards=[{n:'01',label:'事实性说法',body:'所有员工 ／ 每月 ／ 1000元',hint:'这一层，需要逐条找到证据。'}, {n:'02',label:'推断',body:'你这次能报',hint:'这一层，要检查它依赖哪些条件。'}, {n:'03',label:'建议',body:'先付款再申请',hint:'这一层，要看依据是否支持行动。'}];
for(let i=0;i<3;i++){let y=850+i*204;box(c,76,y,1090,180,18,'#FFFFFF');box(c,101,y+28,62,62,14,i===0?accent:'#F2E6DB');text(c,cards[i].n,111,y+42,27,700,i===0?'#FFFFFF':accent);text(c,cards[i].label,186,y+28,33,700);text(c,cards[i].body,186,y+81,36,500);text(c,cards[i].hint,186,y+135,23,400,muted);}
footer(c,'02');await writeFile(path.join(out,'page2-redesign.png'),await image.encode('png'));
}
console.log('Rendered two design samples using existing illustration; zero image-provider calls.');
