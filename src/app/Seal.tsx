import { useEffect, useRef } from 'react';
import type { Voice } from '../v5/voice';

// The mask lives entirely in a small canvas. A coarse coverage grid avoids GPU readbacks.
export function Seal({voice,reveal}:{voice:Voice;reveal:()=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const cells=useRef(new Set<number>());
  const last=useRef<[number,number]|null>(null);
  useEffect(()=>{
    const c=canvas.current!.getContext('2d')!;
    const g=c.createLinearGradient(0,0,140,150);
    ['#332852','#ad9be5','#7fedf8','#fef6b6','#fa83cc','#704fac','#382961'].forEach((color,i)=>g.addColorStop(i/6,color));
    c.fillStyle=g; c.fillRect(0,0,140,200);
    for(let y=0;y<200;y+=2)for(let x=0;x<140;x+=2){
      c.fillStyle=((x*47+y*91+x*y)%19<9)?'#ffffff25':'#110d3020';
      c.fillRect(x,y,2,2);
    }
    c.fillStyle='#17112f';
    for(let x=0;x<140;x+=6){c.fillRect(x,4,4,2);c.fillRect(x,194,4,2);}
    for(let i=-12;i<=12;i++){
      const h=13-Math.abs(i);
      c.fillRect(70+i*4-2,97-h*2,4,h*4);
      if(h>3){c.fillStyle='#ffec8e';c.fillRect(70+i*4-2,97-h*2+7,4,h*4-14);c.fillStyle='#17112f';}
    }
    c.fillRect(61,80,18,34);c.fillRect(56,88,28,18);
    c.fillStyle='#fff';c.fillRect(61,84,6,6);
    c.fillStyle='#211338';c.textAlign='center';c.font='bold 10px monospace';
    c.fillText('✦   03 / 03   ✦',70,28);c.fillText('SCRATCH ME',70,164);
  },[]);
  function rub(e:React.PointerEvent<HTMLCanvasElement>){
    const el=e.currentTarget;
    if(!el.hasPointerCapture(e.pointerId))return;
    const rect=el.getBoundingClientRect(), x=(e.clientX-rect.left)*140/rect.width,y=(e.clientY-rect.top)*200/rect.height;
    const [a,b]=last.current??[x,y], c=el.getContext('2d')!;
    c.globalCompositeOperation='destination-out';c.lineWidth=38;c.lineCap='round';
    c.beginPath(); c.moveTo(a,b); c.lineTo(x+.01,y); c.stroke();
    const n=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/6)),old=cells.current.size;
    for(let i=0;i<=n;i++){
      const u=Math.floor((a+(x-a)*i/n)/10),v=Math.floor((b+(y-b)*i/n)/10);
      for(let j=u-1;j<=u+1;j++)for(let k=v-1;k<=v+1;k++)if(j>=0&&k>=0&&j<14&&k<20)cells.current.add(j+14*k);
    }
    last.current=[x,y];
    if(Math.floor(old/9)!==Math.floor(cells.current.size/9))voice.foil('pull');
    if(cells.current.size>=78)reveal();
  }
  return <canvas ref={canvas} width={140} height={200} className="rip-seal" aria-label="Scratch the silver foil or use Reveal"
    onPointerDown={e=>{if(!e.isPrimary)return;last.current=null;e.currentTarget.setPointerCapture(e.pointerId);rub(e);}}
    onPointerMove={rub}/>;
}
