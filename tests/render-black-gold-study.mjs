import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
GlobalFonts.registerFromPath('C:/Windows/Fonts/simsun.ttc','StudioSong');
GlobalFonts.registerFromPath('C:/Windows/Fonts/timesbi.ttf','StudioNumber');
const W=1242,H=1656,white='#F5EFE2',orange='#FF9A45',gray='#A9A59D';
let c;
function text(s,x,y,size=36,color=white,font='StudioSong',bold=true,italic=false){c.font=`${italic?'italic ':''}${bold?'700 ':''}${size}px "${font}"`;c.textBaseline='top';c.fillStyle=color;c.fillText(s,x,y);}
function stroke(x,y,x2,y2,color='#605246',w=1){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=w;c.stroke();}
function underline(x,y,w){c.save();c.strokeStyle=orange;c.lineWidth=3;c.beginPath();c.moveTo(x,y+14);c.bezierCurveTo(x+w*.36,y-14,x+w*.7,y-10,x+w,y);c.bezierCurveTo(x+w*.8,y-3,x+w*.58,y+3,x+w*.46,y+5);c.stroke();c.restore();}
function rounded(x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
function planet(cx,cy,rx,ry){c.save();c.beginPath();c.ellipse(cx,cy,rx,ry,-.34,0,Math.PI*2);c.clip();const g=c.createRadialGradient(cx-rx*.68,cy-ry*.72,0,cx,cy,rx);g.addColorStop(0,'#6C5140');g.addColorStop(.24,'#2E2722');g.addColorStop(.65,'#171717');g.addColorStop(1,'#0C0D0D');c.fillStyle=g;c.fillRect(0,0,W,H);let s=15837;for(let i=0;i<65000;i++){s=(s*1664525+1013904223)>>>0;const x=s%W;s=(s*1664525+1013904223)>>>0;const y=s%H;c.fillStyle=i%3?'rgba(245,222,193,.027)':'rgba(0,0,0,.12)';c.fillRect(x,y,1+(i%2),1);}c.restore();c.save();for(const [width,alpha,blur]of[[10,.12,36],[5,.28,18],[1.4,.9,5]]){c.beginPath();c.ellipse(cx,cy,rx,ry,-.34,Math.PI*1.04,Math.PI*1.72);c.lineWidth=width;c.strokeStyle=`rgba(255,171,93,${alpha})`;c.shadowBlur=blur;c.shadowColor='#FF973D';c.stroke();}c.restore();}
function base(index){const a=createCanvas(W,H);c=a.getContext('2d');let g=c.createLinearGradient(0,0,W,H);g.addColorStop(0,'#252322');g.addColorStop(.24,'#101112');g.addColorStop(.65,'#121313');g.addColorStop(1,'#292421');c.fillStyle=g;c.fillRect(0,0,W,H);planet(1760,-160,790,460);planet(1760,1172,750,715);planet(795,2190,1270,580);text(`${index}/6`,1103,51,52,white,'StudioNumber',false);stroke(1107,118,1182,118,orange,3);return a;}
function glass(x,y,w,h,hot=false){c.save();rounded(x,y,w,h,23);const g=c.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,hot?'rgba(255,157,67,.72)':'rgba(110,108,102,.17)');g.addColorStop(.28,hot?'rgba(141,83,37,.32)':'rgba(43,44,44,.65)');g.addColorStop(1,'rgba(20,21,22,.92)');c.fillStyle=g;c.fill();const edge=c.createLinearGradient(x,y,x+w,y+h);edge.addColorStop(0,hot?'#FFE0A5':'#77746B');edge.addColorStop(.35,hot?'#FFB66D':'#413F38');edge.addColorStop(1,hot?'#996537':'#262827');c.strokeStyle=edge;c.lineWidth=hot?1.8:1;c.shadowColor='#FF8B31';c.shadowBlur=hot?20:0;c.stroke();c.shadowBlur=0;rounded(x+2,y+2,w-4,h-4,22);c.strokeStyle='rgba(255,255,255,.04)';c.stroke();c.restore();}
function icon(kind,x,y,color=orange){c.save();c.translate(x,y);c.strokeStyle=color;c.lineWidth=3.2;c.lineCap='round';c.lineJoin='round';if(kind==='source'){rounded(0,0,37,44,5);c.stroke();stroke(8,12,29,12,color,3);stroke(8,22,27,22,color,3);stroke(8,32,23,32,color,3);}if(kind==='date'){rounded(0,5,43,36,5);c.stroke();stroke(0,15,43,15,color,3);stroke(11,0,11,10,color,3);stroke(32,0,32,10,color,3);for(let yy=24;yy<=32;yy+=8)for(let xx=11;xx<=32;xx+=10){c.beginPath();c.arc(xx,yy,1.4,0,7);c.stroke();}}if(kind==='scope'){c.beginPath();c.arc(19,12,10,0,7);c.stroke();c.beginPath();c.moveTo(0,44);c.bezierCurveTo(0,20,38,20,38,44);c.stroke();}if(kind==='search'){c.beginPath();c.arc(18,18,16,0,7);c.moveTo(30,30);c.lineTo(45,45);c.stroke();}c.restore();}
function tag(label,x,y,w){c.save();c.beginPath();c.moveTo(x+28,y);c.lineTo(x+w,y);c.lineTo(x+w-24,y+65);c.lineTo(x,y+65);c.closePath();let g=c.createLinearGradient(x,y,x+w,y);g.addColorStop(0,'#FFB56B');g.addColorStop(.6,'#E28B40');g.addColorStop(1,'rgba(97,63,39,.28)');c.fillStyle=g;c.fill();text(label,x+36,y+8,42,'#151413');c.restore();}
function wrap(s,x,y,width,size=35,height=55,color=white){c.font=`700 ${size}px StudioSong`;let row='',yy=y;for(const ch of s){if(ch==='\n'||c.measureText(row+ch).width>width){text(row,x,yy,size,color);row=ch==='\n'?'':ch;yy+=height;}else row+=ch;}if(row){text(row,x,yy,size,color);yy+=height;}return yy;}
function finish(){const p=c.getImageData(0,0,W,H);let s=96032;for(let i=0;i<p.data.length;i+=4){s=(s*1664525+1013904223)>>>0;const n=(s%9)-4;for(let k=0;k<3;k++)p.data[i+k]=Math.max(0,Math.min(255,p.data[i+k]+n*.55));}c.putImageData(p,0,0);}
const out=path.resolve('tests/artifacts/artwork-review');
{
const a=base(1);
text('AI说得肯定',75,161,126);text('先查',75,320,139);text('3',367,279,211,orange,'StudioNumber',false);text('件事',491,320,139);
underline(77,483,630);text('语气不是证据，原文才是起点',83,538,44,white,'StudioSong',false);
stroke(85,615,194,615,orange,4);
const checks=[['source','原始出处','谁发布的，原文在哪里'],['date','日期与版本','现在是否仍然适用'],['scope','适用条件','对象、范围是否一致']];
for(let i=0;i<3;i++){let y=691+i*160;glass(78,y,560,135,i===0);icon(checks[i][0],111,y+40,i===0?'#FFE0B2':orange);text(checks[i][1],177,y+21,47);text(checks[i][2],178,y+84,25,gray,'StudioSong',false);}
text('核对依据',691,737,94);text('再作判断',691,858,94);icon('search',887,1000,orange);underline(683,1082,478);
tag('把回答追溯到证据',83,1248,614);
text('拆说法',91,1360,48);text('→',305,1360,39,orange);text('找原文',377,1360,48);text('→',591,1360,39,orange);text('逐项对照',665,1360,48);
stroke(85,1462,187,1462,orange,4);text('跟着虚构例子练，不把肯定语气当成事实。',85,1490,32,white,'StudioSong',false);text('胡说AI',963,1561,45,white,'StudioSong',true,true);underline(963,1616,196);
finish();await writeFile(path.join(out,'black-gold-cover.png'),await a.encode('png'));
}
{
const a=base(2);text('一句回答',78,137,124);text('拆成',78,290,121);text('3',320,255,185,orange,'StudioNumber',false);text('层再看',438,290,121);underline(76,443,564);
tag('教学虚构 · 不对应真实公司',78,513,760);
glass(78,604,1086,231,true);text('示例回答',103,627,23,orange);wrap('“所有员工每月可报销1000元学习费用，所以你这次买课应该能报，建议先付款再申请。”',108,678,1024,36,56);
const items=[['01','事实性说法','所有员工 ／ 每月 ／ 1000元','找到原文，逐条核对。'],['02','推断','你这次能报','检查这句话依赖哪些条件。'],['03','建议','先付款再申请','看依据是否足以支持行动。']];
for(let i=0;i<3;i++){const y=899+i*169;glass(78,y,1086,144,i===0);let g=c.createLinearGradient(103,y,183,y+100);g.addColorStop(0,'#FFC279');g.addColorStop(1,'#D8752B');c.fillStyle=g;c.beginPath();c.moveTo(113,y+27);c.lineTo(186,y+27);c.lineTo(171,y+108);c.lineTo(98,y+108);c.closePath();c.fill();text(items[i][0],114,y+39,42,'#171512','StudioNumber',false);text(items[i][1],221,y+26,41);text(items[i][2],532,y+32,32);stroke(221,y+84,1118,y+84,'#63503A');text(items[i][3],225,y+103,25,gray,'StudioSong',false);}
stroke(84,1460,192,1460,orange,4);text('先分清它在说什么，再决定怎样核实。',82,1490,37,white,'StudioSong',false);text('胡说AI',963,1561,45,white,'StudioSong',true,true);underline(963,1616,196);
finish();await writeFile(path.join(out,'black-gold-page2.png'),await a.encode('png'));
}
console.log('Rendered two black/gold artwork samples. No provider calls or note changes.');
