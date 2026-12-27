import {CARTRIDGES,RIFLES,RETICLES,LIMITS,copyLoadout,loadEquipment,validateProfile,type Loadout,type BallisticProfile,type ReticleId} from './profiles';
import {drawReticle} from './reticles';

export class EquipmentMenu {
  private dialog:HTMLDialogElement;private saved:Loadout[]=[];private busy=false;
  constructor(private options:{getActive:()=>Loadout;canApply:()=>boolean;apply:(loadout:Loadout)=>Promise<void>}){
    this.dialog=document.createElement('dialog');this.dialog.id='equipment-dialog';
    this.dialog.innerHTML=`<div class="equipment-top"><div><div class="eyebrow">THE WORKBENCH</div><h2>Your rifle. Your setup.</h2></div><button id="equipment-close" aria-label="Close workbench">✕</button></div>
      <div class="equipment-columns"><section><h3>01 / RIFLE</h3><label>Rifle configuration<select id="rifle-select"></select></label><p id="rifle-description" class="equipment-note"></p>
      <h3>02 / CARTRIDGE</h3><label>Start from a preset<select id="cartridge-select"></select></label><label>Profile name<input id="profile-name" type="text" maxlength="64" autocomplete="off"></label>
      <div class="profile-grid"><label>Muzzle velocity <select id="velocity-unit" aria-label="Velocity units"><option value="1">ft/s</option><option value="0.3048">m/s</option></select><input id="profile-fps" type="number" step="any" required></label>
      <label>Bullet diameter <select id="diameter-unit" aria-label="Diameter units"><option value="1">in</option><option value="25.4">mm</option></select><input id="profile-diameterInches" type="number" step="any" required></label>
      <label>Bullet weight <select id="weight-unit" aria-label="Weight units"><option value="1">grains</option><option value="0.06479891">grams</option></select><input id="profile-weightGrains" type="number" step="any" required></label>
      <label>Ballistic coefficient<input id="profile-bc" type="number" min="0.02" max="1.5" step="any" required></label>
      <label>BC drag model<select id="profile-dragModel"><option>G7</option><option>G1</option></select></label>
      <label>Zero distance · yd<input id="profile-zeroYards" type="number" min="25" max="1000" step="any" required></label>
      <label>Sight height · in<input id="profile-sightInches" type="number" min="0.1" max="6" step="any" required></label></div>
      <p class="equipment-note">Use the BC for the selected G1 or G7 model; the two values are not interchangeable. Zero is established at 15°C, 1013.25 hPa, dry air and no wind.</p><p id="cartridge-source" class="equipment-note"></p></section>
      <section><h3>03 / RETICLE</h3><label>First focal plane reticle<select id="reticle-select"></select></label><canvas id="reticle-preview" width="420" height="310" aria-label="Selected reticle preview"></canvas><p id="reticle-description" class="equipment-note"></p><p id="reticle-variant" class="equipment-note"></p><dl id="reticle-dimensions" class="reticle-dimensions"></dl><p id="reticle-source" class="equipment-note"></p><p class="equipment-note">Manufacturer dimensions in mil / MRAD. Lettering and undimensioned artwork are approximated. Game renderings; no affiliation or endorsement.</p>
      <h3>04 / SAVED SETUPS</h3><label>Your local library<select id="saved-select"><option value="">Choose a saved setup…</option></select></label><div class="setup-buttons"><button id="save-setup">SAVE SETUP</button><button id="delete-setup">DELETE SELECTED</button></div><p class="equipment-note">Saved in this browser. Rifle configuration and cartridge are independent. Rifle appearance, capacity and handling are fictional game presets.</p></section></div>
      <div class="equipment-bottom"><p id="equipment-message" role="status"></p><button id="apply-loadout" class="primary">APPLY TO RANGE <span>↗</span></button></div>`;
    document.body.appendChild(this.dialog);
    try{this.saved=loadEquipment(localStorage).saved;}catch{/* Storage is optional. */}
    this.fillOptions('rifle-select',RIFLES.map(r=>[r.id,r.name]));
    this.fillOptions('cartridge-select',[...CARTRIDGES.map(c=>[c.id,c.profile.name] as [string,string]),['custom','Custom cartridge']]);
    this.fillOptions('reticle-select',RETICLES.map(r=>[r.id,r.name]));this.savedOptions();
    this.el('equipment-close').onclick=()=>this.dialog.close();this.dialog.addEventListener('cancel',e=>{if(this.busy)e.preventDefault();});
    this.el('rifle-select').onchange=()=>this.describe();this.el('reticle-select').onchange=()=>this.preview();
    this.el('cartridge-select').onchange=()=>{const p=CARTRIDGES.find(c=>c.id===this.input('cartridge-select').value);if(p){this.fillProfile(p.profile);this.describeSource(p.source);}else this.describeSource();};
    for(const [id,key] of [['velocity-unit','fps'],['diameter-unit','diameterInches'],['weight-unit','weightGrains']] as const){
      const el=this.input(id);el.dataset.previous=el.value;
      el.onchange=()=>{const field=this.input('profile-'+key),n=Number(field.value);if(field.value.trim()&&Number.isFinite(n)){const canonical=field.value===field.dataset.lastDisplay?Number(field.dataset.canonical):n/Number(el.dataset.previous);field.value=String(Number((canonical*Number(el.value)).toFixed(6)));field.dataset.canonical=String(canonical);field.dataset.lastDisplay=field.value;}else delete field.dataset.lastDisplay;el.dataset.previous=el.value;this.unitLimits();};
    }
    for(const el of this.dialog.querySelectorAll<HTMLInputElement>('input'))el.addEventListener('input',()=>{this.input('cartridge-select').value='custom';this.describeSource();});
    this.el('profile-dragModel').onchange=()=>{this.input('cartridge-select').value='custom';this.describeSource();};
    this.el('saved-select').onchange=()=>{const id=this.input('saved-select').value;if(id!=='')this.populate(this.saved[Number(id)]);};
    this.el('save-setup').onclick=()=>this.saveDraft();this.el('delete-setup').onclick=()=>this.deleteSaved();
    this.el('apply-loadout').onclick=()=>void this.applyDraft();
  }
  private el(id:string){return this.dialog.querySelector<HTMLElement>('#'+id)!;}
  private input(id:string){return this.el(id) as HTMLInputElement;}
  private fillOptions(id:string,rows:[string,string][]){const el=this.el(id) as HTMLSelectElement;el.replaceChildren(...rows.map(([value,label])=>new Option(label,value)));}
  private savedOptions(){this.fillOptions('saved-select',[['','Choose a saved setup…'],...this.saved.map((s,i)=>[String(i),s.profile.name] as [string,string])]);}
  private factor(key:string){return key==='fps'?Number(this.input('velocity-unit').value):key==='diameterInches'?Number(this.input('diameter-unit').value):key==='weightGrains'?Number(this.input('weight-unit').value):1;}
  private unitLimits(){for(const [key,r] of Object.entries(LIMITS)){const el=this.input('profile-'+key),f=this.factor(key);el.min=String(r.min*f);el.max=String(r.max*f);}}
  private fillProfile(p:BallisticProfile){
    this.input('profile-name').value=p.name;this.input('profile-dragModel').value=p.dragModel;
    for(const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]){const field=this.input('profile-'+key);field.value=String(Number((p[key]*this.factor(key)).toFixed(6)));field.dataset.canonical=String(p[key]);field.dataset.lastDisplay=field.value;}
    this.unitLimits();
  }
  private populate(loadout:Loadout){this.input('rifle-select').value=loadout.rifleId;this.input('reticle-select').value=loadout.reticle;this.fillProfile(loadout.profile);
    const p=CARTRIDGES.find(c=>Object.entries(c.profile).every(([key,value])=>loadout.profile[key as keyof BallisticProfile]===value));this.input('cartridge-select').value=p?.id??'custom';this.describeSource(p?.source);this.describe();this.preview();}
  private read():Loadout{
    const profile={name:this.input('profile-name').value.trim(),dragModel:this.input('profile-dragModel').value} as BallisticProfile;
    for(const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]){const field=this.input('profile-'+key),text=field.value;profile[key]=text.trim()?(text===field.dataset.lastDisplay?Number(field.dataset.canonical):Number(text)/this.factor(key)):NaN;}
    const errors=validateProfile(profile);if(errors.length)throw new Error(errors.join(' '));
    return {rifleId:this.input('rifle-select').value,reticle:this.input('reticle-select').value as ReticleId,profile};
  }
  private describe(){this.el('rifle-description').textContent=RIFLES.find(r=>r.id===this.input('rifle-select').value)!.description;}
  private describeSource(url?:string){const el=this.el('cartridge-source');el.replaceChildren();if(url){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.textContent='Manufacturer cartridge reference ↗';el.append(a);}else el.textContent='Custom values · changing weight or diameter while holding BC fixed does not change point-mass drop; BC represents aerodynamic deceleration. Weight changes energy and recoil feedback.';}
  private preview(){const id=this.input('reticle-select').value as ReticleId,c=this.el('reticle-preview') as HTMLCanvasElement,ctx=c.getContext('2d')!;ctx.fillStyle='#c4c2a4';ctx.fillRect(0,0,c.width,c.height);ctx.save();ctx.beginPath();ctx.arc(210,155,146,0,Math.PI*2);ctx.clip();drawReticle(ctx,id,210,120,900,18);ctx.restore();const spec=RETICLES.find(r=>r.id===id)!;this.el('reticle-description').textContent=spec.description;this.el('reticle-variant').textContent=spec.variant??'Generic game reticle · FFP';const dimensions=this.el('reticle-dimensions');dimensions.replaceChildren();for(const [label,value] of spec.dimensions??[]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;dimensions.append(dt,dd);}const source=this.el('reticle-source');source.replaceChildren();if(spec.source){const a=document.createElement('a');a.href=spec.source;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Published subtension sheet ↗';source.append(a);}}
  private message(text:string,error=false){this.el('equipment-message').textContent=text;this.el('equipment-message').classList.toggle('invalid',error);}
  private persist(active=this.options.getActive()){localStorage.setItem('long-range-steel-equipment-v1',JSON.stringify({active,saved:this.saved}));}
  private saveDraft(){try{const p=this.read(),existing=this.saved.findIndex(x=>x.profile.name.toLowerCase()===p.profile.name.toLowerCase());if(existing<0&&this.saved.length>=20)throw new Error('Library full. Delete one of the 20 saved setups first.');if(existing>=0)this.saved[existing]=copyLoadout(p);else this.saved.push(copyLoadout(p));this.persist();this.savedOptions();this.input('saved-select').value=String(existing<0?this.saved.length-1:existing);this.message('Setup saved locally. Apply to use it on the range.');}catch(e){this.message(String((e as Error).message),true);}}
  private deleteSaved(){const id=this.input('saved-select').value;if(id===''){this.message('Choose a saved setup to delete.',true);return;}const [gone]=this.saved.splice(Number(id),1);try{this.persist();this.savedOptions();this.message('Saved setup deleted. Active rifle is unchanged.');}catch{this.saved.splice(Number(id),0,gone);this.message('Browser storage is unavailable.',true);}}
  private async applyDraft(){
    if(this.busy)return;
    if(!this.options.canApply()){this.message('A shot or reload is still active. Close this panel, return to the range, and let it finish first.',true);return;}
    try{const p=this.read();this.busy=true;this.dialog.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select').forEach(el=>el.disabled=true);this.message('Establishing zero and updating the range card…');
      await this.options.apply(copyLoadout(p));try{this.persist(p);}catch{/* Applied even if storage is unavailable. */}this.dialog.close();
    }catch(e){this.message(`Could not apply setup: ${(e as Error).message}`,true);}
    finally{this.busy=false;this.dialog.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select').forEach(el=>el.disabled=false);}
  }
  open(){if(this.busy)return;this.populate(this.options.getActive());this.message(this.options.canApply()?'Apply establishes the chosen zero, resets turrets and loads a fresh magazine.':'A shot or reload is still active. Return to the range and let it finish before changing equipment.');this.dialog.showModal();}
}
