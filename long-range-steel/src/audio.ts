// Original procedural audio. No samples, network requests or third-party audio assets.
export class RangeAudio {
  ctx?:AudioContext; master?:GainNode; muted=false; volume=1;
  private get gain(){return this.muted?0:.45*this.volume;}
  async start(){
    if(!this.ctx){this.ctx=new AudioContext();this.master=this.ctx.createGain();this.master.gain.value=this.gain;this.master.connect(this.ctx.destination);this.noise(2,.016,550,true);}
    await this.ctx.resume();
  }
  mute(value:boolean){this.muted=value;this.apply();}
  /** 0 to 1. */
  setVolume(value:number){this.volume=value;this.apply();}
  private apply(){if(this.master)this.master.gain.setTargetAtTime(this.gain,this.ctx!.currentTime,.05);}
  private noise(duration:number,volume:number,cutoff:number,loop=false){
    if(!this.ctx||!this.master)return;
    const c=this.ctx,b=c.createBuffer(1,Math.floor(c.sampleRate*duration),c.sampleRate),data=b.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*(loop?1:Math.exp(-i/data.length*6));
    const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();source.buffer=b;source.loop=loop;filter.type='lowpass';filter.frequency.value=cutoff;gain.gain.value=volume;source.connect(filter);filter.connect(gain);gain.connect(this.master);source.start();
  }
  private tone(freq:number,duration:number,volume:number,delay=0,type:OscillatorType='sine'){
    if(!this.ctx||!this.master)return;
    const c=this.ctx,o=c.createOscillator(),g=c.createGain(),t=c.currentTime+delay;o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(freq*.88,t+duration);g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(this.master);o.start(t);o.stop(t+duration);
  }
  fire(){this.noise(.3,1.4,6500);this.tone(100,.25,.6);this.tone(64,.6,.22,.07);}
  /** One turret click; a full turn sounds heavier. */
  click(turn=false){this.noise(.018,turn?.3:.16,turn?2600:5200);this.tone(turn?900:1900,.018,turn?.07:.035);}
  bolt(){this.noise(.12,.3,4200);this.tone(700,.045,.08);this.tone(1100,.04,.08,.13);}
  reload(){this.noise(.35,.2,1800);this.tone(360,.1,.14);this.tone(720,.09,.12,.65);}
  steel(distance:number){const volume=Math.max(.1,.65/(1+distance/350));[793,1211,1873,2933].forEach((f,i)=>this.tone(f,2.2-i*.25,volume/(i+1)));this.noise(.06,volume*.2,6000);}
  async pause(value:boolean){if(this.ctx){if(value)await this.ctx.suspend();else await this.ctx.resume();}}
}
