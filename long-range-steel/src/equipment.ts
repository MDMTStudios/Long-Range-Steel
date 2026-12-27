import {CARTRIDGES,RIFLES,RETICLES,LIMITS,OPTIONAL_LIMITS,copyLoadout,loadEquipment,validateProfile,type Loadout,type BallisticProfile,type ReticleId} from './profiles';
import {drawReticle} from './reticles';
import {DRAG_LIMITS,dragText,parseDrag,sectionalDensity} from './drag';

export class EquipmentMenu {
  private dialog:HTMLDialogElement;private saved:Loadout[]=[];private busy=false;
  constructor(private options:{getActive:()=>Loadout;canApply:()=>boolean;apply:(loadout:Loadout)=>Promise<void>}){
    this.dialog=document.createElement('dialog');this.dialog.id='equipment-dialog';
    this.dialog.innerHTML=`<div class="equipment-top"><div><div class="eyebrow">THE WORKBENCH</div><h2>Your rifle. Your setup.</h2></div><button id="equipment-close" aria-label="Close workbench">✕</button></div>
      <div class="equipment-columns"><section><h3>01 / RIFLE</h3><label>Rifle configuration<select id="rifle-select"></select></label><label id="rifle-name-row">Rifle name<input id="rifle-name" type="text" maxlength="40" autocomplete="off" placeholder="My own rifle"></label><p id="rifle-description" class="equipment-note"></p>
      <h3>02 / CARTRIDGE</h3><label>Start from a preset<select id="cartridge-select"></select></label><label>Profile name<input id="profile-name" type="text" maxlength="64" autocomplete="off"></label>
      <div class="profile-grid"><label>Muzzle velocity <select id="velocity-unit" aria-label="Velocity units"><option value="1">ft/s</option><option value="0.3048">m/s</option></select><input id="profile-fps" type="number" step="any" required></label>
      <label>Bullet diameter <select id="diameter-unit" aria-label="Diameter units"><option value="1">in</option><option value="25.4">mm</option></select><input id="profile-diameterInches" type="number" step="any" required></label>
      <label>Bullet weight <select id="weight-unit" aria-label="Weight units"><option value="1">grains</option><option value="0.06479891">grams</option></select><input id="profile-weightGrains" type="number" step="any" required></label>
      <label id="bc-row">Ballistic coefficient<input id="profile-bc" type="number" min="0.02" max="1.5" step="any" required></label>
      <label>Drag<select id="profile-dragModel"><option value="G7">BC, G7</option><option value="G1">BC, G1</option><option value="custom">My drag curve</option></select></label>
      <label>Zero distance · yd<input id="profile-zeroYards" type="number" min="25" max="1000" step="any" required></label>
      <label>Sight height · in<input id="profile-sightInches" type="number" min="0.1" max="6" step="any" required></label>
      <label>Barrel twist · in per turn<input id="profile-twistInches" type="number" step="any" placeholder="Optional"></label>
      <label>Bullet length <select id="length-unit" aria-label="Length units"><option value="1">in</option><option value="25.4">mm</option></select><input id="profile-lengthInches" type="number" step="any" placeholder="Optional"></label></div>
      <div id="drag-editor"><label>Drag curve · Mach and Cd, one pair per line<textarea id="profile-drag" rows="7" spellcheck="false" autocomplete="off" placeholder="0.50 0.230&#10;0.90 0.270&#10;1.00 0.380&#10;1.50 0.340&#10;2.50 0.260"></textarea></label>
      <div class="setup-buttons"><button id="drag-file-button">OPEN A FILE</button><input id="drag-file" type="file" accept=".drg,.txt,.csv,.tsv,text/plain,text/csv" hidden></div>
      <canvas id="drag-plot" width="420" height="120" role="img" aria-label="Drag curve"></canvas><p id="drag-summary" class="equipment-note" role="status"></p></div>
      <p class="equipment-note">Twist and length switch on spin drift and aerodynamic jump for your bullet. Use a minus sign for left-hand twist.</p>
      <p id="bc-note" class="equipment-note">Use the BC for the selected G1 or G7 model; the two values are not interchangeable.</p><p class="equipment-note">Zero is established at 15°C, 1013.25 hPa, dry air and no wind.</p><p id="cartridge-source" class="equipment-note"></p></section>
      <section><h3>03 / RETICLE</h3><label>First focal plane reticle<select id="reticle-select"></select></label><canvas id="reticle-preview" width="420" height="310" aria-label="Selected reticle preview"></canvas><p id="reticle-description" class="equipment-note"></p><p id="reticle-variant" class="equipment-note"></p><dl id="reticle-dimensions" class="reticle-dimensions"></dl><p id="reticle-source" class="equipment-note"></p><p class="equipment-note">Manufacturer dimensions in mil / MRAD. Lettering and undimensioned artwork are approximated. Game renderings; no affiliation or endorsement.</p>
      <h3>04 / SAVED SETUPS</h3><label>Your local library<select id="saved-select"><option value="">Choose a saved setup…</option></select></label><div class="setup-buttons"><button id="save-setup">SAVE SETUP</button><button id="delete-setup">DELETE SELECTED</button></div><p class="equipment-note">Saved in this browser. Rifle configuration and cartridge are independent. Rifle appearance, capacity and handling are fictional game presets.</p></section></div>
      <div class="equipment-bottom"><p id="equipment-message" role="status"></p><button id="apply-loadout" class="primary">APPLY TO RANGE <span>↗</span></button></div>`;
    document.body.appendChild(this.dialog);
    try{this.saved=loadEquipment(localStorage).saved;}catch{/* Storage is optional. */}
    this.fillOptions('rifle-select',RIFLES.map(r=>[r.id,r.name]));
    this.fillOptions('cartridge-select',[...CARTRIDGES.map(c=>[c.id,c.profile.name] as [string,string]),['custom','Custom cartridge']]);
    this.fillOptions('reticle-select',RETICLES.map(r=>[r.id,r.name]));this.savedOptions();
    this.el('equipment-close').onclick=()=>this.dialog.close();this.dialog.addEventListener('cancel',e=>{if(this.busy)e.preventDefault();});
    this.el('rifle-select').onchange=()=>{this.describe();if(this.input('rifle-select').value==='own'){this.input('cartridge-select').value='custom';this.describeSource();}};this.el('reticle-select').onchange=()=>this.preview();
    this.el('cartridge-select').onchange=()=>{const p=CARTRIDGES.find(c=>c.id===this.input('cartridge-select').value);if(p){this.fillProfile(p.profile);this.describeSource(p.source);}else this.describeSource();};
    for(const [id,key] of [['velocity-unit','fps'],['diameter-unit','diameterInches'],['weight-unit','weightGrains'],['length-unit','lengthInches']] as const){
      const el=this.input(id);el.dataset.previous=el.value;
      el.onchange=()=>{const field=this.input('profile-'+key),n=Number(field.value);if(field.value.trim()&&Number.isFinite(n)){const canonical=field.value===field.dataset.lastDisplay?Number(field.dataset.canonical):n/Number(el.dataset.previous);field.value=String(Number((canonical*Number(el.value)).toFixed(6)));field.dataset.canonical=String(canonical);field.dataset.lastDisplay=field.value;}else delete field.dataset.lastDisplay;el.dataset.previous=el.value;this.unitLimits();};
    }
    for(const el of this.dialog.querySelectorAll<HTMLInputElement>('input:not(#rifle-name):not([type=file]),textarea'))el.addEventListener('input',()=>{this.message('');this.input('cartridge-select').value='custom';this.describeSource();});
    this.el('profile-dragModel').onchange=()=>{this.input('cartridge-select').value='custom';this.describeSource();this.showDrag();};
    this.el('profile-drag').oninput=()=>this.showDrag();for(const id of ['profile-weightGrains','profile-diameterInches'])this.input(id).addEventListener('input',()=>this.showDrag());
    this.el('drag-file-button').onclick=()=>this.el('drag-file').click();
    this.el('drag-file').onchange=async()=>{
      const field=this.input('drag-file'),file=field.files?.[0];field.value='';if(!file)return;
      if(file.size>200000){this.message('That file is too large for a drag curve.',true);return;}
      this.input('profile-drag').value=await file.text();this.input('cartridge-select').value='custom';this.describeSource();this.showDrag();
    };
    this.el('saved-select').onchange=()=>{const id=this.input('saved-select').value;if(id!=='')this.populate(this.saved[Number(id)]);};
    this.el('save-setup').onclick=()=>this.saveDraft();this.el('delete-setup').onclick=()=>this.deleteSaved();
    this.el('apply-loadout').onclick=()=>void this.applyDraft();
  }
  private el(id:string){return this.dialog.querySelector<HTMLElement>('#'+id)!;}
  private input(id:string){return this.el(id) as HTMLInputElement;}
  private fillOptions(id:string,rows:[string,string][]){const el=this.el(id) as HTMLSelectElement;el.replaceChildren(...rows.map(([value,label])=>new Option(label,value)));}
  private savedOptions(){this.fillOptions('saved-select',[['','Choose a saved setup…'],...this.saved.map((s,i)=>[String(i),s.profile.name] as [string,string])]);}
  private factor(key:string){return key==='fps'?Number(this.input('velocity-unit').value):key==='diameterInches'?Number(this.input('diameter-unit').value):key==='weightGrains'?Number(this.input('weight-unit').value):key==='lengthInches'?Number(this.input('length-unit').value):1;}
  private unitLimits(){for(const [key,r] of Object.entries(LIMITS)){const el=this.input('profile-'+key),f=this.factor(key);el.min=String(r.min*f);el.max=String(r.max*f);}}
  private fillProfile(p:BallisticProfile){
    this.input('profile-name').value=p.name;this.input('profile-dragModel').value=p.dragModel;
    for(const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]){const field=this.input('profile-'+key);field.value=String(Number((p[key]*this.factor(key)).toFixed(6)));field.dataset.canonical=String(p[key]);field.dataset.lastDisplay=field.value;}
    for(const key of Object.keys(OPTIONAL_LIMITS) as (keyof typeof OPTIONAL_LIMITS)[]){const field=this.input('profile-'+key),n=p[key];field.value=n===undefined?'':String(Number((n*this.factor(key)).toFixed(6)));if(n===undefined)delete field.dataset.lastDisplay;else{field.dataset.canonical=String(n);field.dataset.lastDisplay=field.value;}}
    this.input('profile-drag').value=p.drag?dragText(p.drag):'';this.unitLimits();this.showDrag();
  }
  /** Shows the fields that belong to the chosen kind of drag, and what was understood of a curve. */
  private showDrag(){
    const own=this.input('profile-dragModel').value==='custom',summary=this.el('drag-summary'),canvas=this.el('drag-plot') as HTMLCanvasElement,ctx=canvas.getContext('2d')!;
    this.el('bc-row').hidden=this.el('bc-note').hidden=own;this.el('drag-editor').hidden=!own;if(!own)return;
    ctx.clearRect(0,0,canvas.width,canvas.height);const text=this.input('profile-drag').value;
    if(!text.trim()){summary.textContent=`Paste a curve of ${DRAG_LIMITS.points[0]} or more points, or open a file such as a Lapua .drg.`;return;}
    try{
      const points=parseDrag(text),last=points.at(-1)!.mach,top=Math.max(...points.map(p=>p.cd))*1.1;
      ctx.strokeStyle='#e0b06c';ctx.lineWidth=2;ctx.beginPath();for(const p of points)ctx.lineTo(4+p.mach/last*412,116-p.cd/top*112);ctx.stroke();
      const density=sectionalDensity(this.number('weightGrains'),this.number('diameterInches'));
      summary.textContent=`${points.length} points, Mach ${points[0].mach}–${last}, highest Cd ${Math.max(...points.map(p=>p.cd))}.${Number.isFinite(density)?` Sectional density ${density.toFixed(3)} from the weight and diameter.`:''}`;
    }catch(e){summary.textContent=(e as Error).message;}
  }
  private number(key:string){const field=this.input('profile-'+key),text=field.value;return text.trim()?(text===field.dataset.lastDisplay?Number(field.dataset.canonical):Number(text)/this.factor(key)):NaN;}
  private populate(loadout:Loadout){this.input('rifle-select').value=loadout.rifleId;this.input('reticle-select').value=loadout.reticle;this.input('rifle-name').value=loadout.rifleName??'';this.fillProfile(loadout.profile);
    const {lengthInches,twistInches}=loadout.profile,p=lengthInches||twistInches?undefined:CARTRIDGES.find(c=>Object.entries(c.profile).every(([key,value])=>loadout.profile[key as keyof BallisticProfile]===value));this.input('cartridge-select').value=p?.id??'custom';this.describeSource(p?.source);this.describe();this.preview();}
  private read():Loadout{
    const profile={name:this.input('profile-name').value.trim(),dragModel:this.input('profile-dragModel').value} as BallisticProfile;
    for(const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[])profile[key]=this.number(key);
    for(const key of Object.keys(OPTIONAL_LIMITS) as (keyof typeof OPTIONAL_LIMITS)[])if(this.input('profile-'+key).value.trim())profile[key]=this.number(key);
    if(profile.dragModel==='custom'){profile.drag=parseDrag(this.input('profile-drag').value);if(!(profile.bc>=LIMITS.bc.min&&profile.bc<=LIMITS.bc.max))profile.bc=.3;/* Kept for a later switch back; unused. */}
    const errors=validateProfile(profile);if(errors.length)throw new Error(errors.join(' '));
    const rifleId=this.input('rifle-select').value,rifleName=this.input('rifle-name').value.trim();
    return {...rifleId==='own'&&rifleName&&{rifleName},rifleId,reticle:this.input('reticle-select').value as ReticleId,profile};
  }
  private describe(){this.el('rifle-name-row').hidden=this.input('rifle-select').value!=='own';this.el('rifle-description').textContent=RIFLES.find(r=>r.id===this.input('rifle-select').value)!.description;}
  private describeSource(url?:string){const el=this.el('cartridge-source');el.replaceChildren();if(url){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.textContent='Manufacturer cartridge reference ↗';el.append(a);}else el.textContent=this.input('profile-dragModel').value==='custom'?'Custom values · with your own curve, weight and diameter set the sectional density and so the drop.':'Custom values · changing weight or diameter while holding BC fixed does not change point-mass drop; BC represents aerodynamic deceleration. Weight changes energy and recoil feedback.';}
  private preview(){const id=this.input('reticle-select').value as ReticleId,c=this.el('reticle-preview') as HTMLCanvasElement,ctx=c.getContext('2d')!;ctx.fillStyle='#c4c2a4';ctx.fillRect(0,0,c.width,c.height);ctx.save();ctx.beginPath();ctx.arc(210,155,146,0,Math.PI*2);ctx.clip();drawReticle(ctx,id,210,120,900,18);ctx.restore();const spec=RETICLES.find(r=>r.id===id)!;this.el('reticle-description').textContent=spec.description;this.el('reticle-variant').textContent=spec.variant??'Generic game reticle · FFP';const dimensions=this.el('reticle-dimensions');dimensions.replaceChildren();for(const [label,value] of spec.dimensions??[]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;dimensions.append(dt,dd);}const source=this.el('reticle-source');source.replaceChildren();if(spec.source){const a=document.createElement('a');a.href=spec.source;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Published subtension sheet ↗';source.append(a);}}
  private message(text:string,error=false){this.el('equipment-message').textContent=text;this.el('equipment-message').classList.toggle('invalid',error);}
  private persist(active=this.options.getActive()){localStorage.setItem('long-range-steel-equipment-v1',JSON.stringify({active,saved:this.saved}));}
  private saveDraft(){try{const p=this.read(),existing=this.saved.findIndex(x=>x.profile.name.toLowerCase()===p.profile.name.toLowerCase());if(existing<0&&this.saved.length>=20)throw new Error('Library full. Delete one of the 20 saved setups first.');if(existing>=0)this.saved[existing]=copyLoadout(p);else this.saved.push(copyLoadout(p));this.persist();this.savedOptions();this.input('saved-select').value=String(existing<0?this.saved.length-1:existing);this.message('Setup saved locally. Apply to use it on the range.');}catch(e){this.message(String((e as Error).message),true);}}
  private deleteSaved(){const id=this.input('saved-select').value;if(id===''){this.message('Choose a saved setup to delete.',true);return;}const [gone]=this.saved.splice(Number(id),1);try{this.persist();this.savedOptions();this.message('Saved setup deleted. Active rifle is unchanged.');}catch{this.saved.splice(Number(id),0,gone);this.message('Browser storage is unavailable.',true);}}
  private async applyDraft(){
    if(this.busy)return;
    if(!this.options.canApply()){this.message('A shot or reload is still active. Close this panel, return to the range, and let it finish first.',true);return;}
    try{const p=this.read();this.busy=true;this.dialog.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select,textarea').forEach(el=>el.disabled=true);this.message('Establishing zero and updating the range card…');
      await this.options.apply(copyLoadout(p));try{this.persist(p);}catch{/* Applied even if storage is unavailable. */}this.dialog.close();
    }catch(e){this.message(`Could not apply setup: ${(e as Error).message}`,true);}
    finally{this.busy=false;this.dialog.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select,textarea').forEach(el=>el.disabled=false);}
  }
  open(){if(this.busy)return;this.populate(this.options.getActive());this.message(this.options.canApply()?'Apply establishes the chosen zero, resets turrets and loads a fresh magazine.':'A shot or reload is still active. Return to the range and let it finish before changing equipment.');this.dialog.showModal();}
}
