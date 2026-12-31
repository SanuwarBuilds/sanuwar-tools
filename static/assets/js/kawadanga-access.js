"use strict";
(() => {
  Object.assign(assameseLabels,{
    "Activity history":"কাৰ্যকলাপৰ ইতিহাস","Authorised users":"অনুমোদিত ব্যৱহাৰকাৰী","Sync sessions":"ছিংক ছেছন",
    "Security alerts":"সুৰক্ষা সতৰ্কবাণী","Backup & restore":"বেকআপ আৰু পুনৰুদ্ধাৰ","Private PDF":"ব্যক্তিগত PDF",
    "Save private activity on this device?":"এই ডিভাইচত ব্যক্তিগত ইতিহাস সংৰক্ষণ কৰিবনে?",
    "Add":"যোগ","Edit":"সম্পাদনা","Refund":"ধন ঘূৰাই দিয়া","Waive fee":"মাচুল ৰেহাই","Owner":"স্বত্বাধিকাৰী",
    "Enabled":"সক্ৰিয়","Disabled":"নিষ্ক্ৰিয়","View only":"কেৱল চাব পাৰিব","Enable":"সক্ৰিয় কৰক","Disable":"নিষ্ক্ৰিয় কৰক",
    "Personal six-digit code":"ব্যক্তিগত ছয় অংকৰ কোড","Permissions":"অনুমতি","Reset code":"কোড সলনি কৰক",
    "Force logout":"সকলো ডিভাইচৰ পৰা লগ আউট","Add user":"ব্যৱহাৰকাৰী যোগ কৰক","+ Add user":"+ ব্যৱহাৰকাৰী যোগ কৰক",
    "This signs the user out on all devices.":"সকলো ডিভাইচৰ পৰা ব্যৱহাৰকাৰীজন লগ আউট হ’ব।",
    "Active":"সক্ৰিয়","Expired":"ম্যাদ উকলিল","Expires":"ম্যাদ শেষ","Signed in":"লগ ইন","Signed out":"লগ আউট",
    "Published once":"এবাৰ প্ৰকাশ কৰা হ’ল","Revoked":"অনুমতি বাতিল","One-time access":"এবাৰৰ অনুমতি",
    "View changes":"পৰিৱৰ্তন চাওক","changes":"পৰিৱৰ্তন","Failed code":"ভুল কোড","New device":"নতুন ডিভাইচ",
    "Repeated failed codes":"বাৰে বাৰে ভুল কোড","Failed password":"ভুল পাছৱৰ্ড","Multiple deletions":"একাধিক তথ্য মচা হৈছে",
    "Deleted entry":"তথ্য মচা হৈছে","Activity hidden":"কাৰ্যকলাপ লুকুওৱা হৈছে","Amount changed":"টকাৰ পৰিমাণ সলনি হৈছে",
    "Owner activated":"স্বত্বাধিকাৰী সক্ৰিয় হৈছে","Choose a different code.":"অন্য কোড বাছক।","Permission denied.":"অনুমতি নাই।",
    "Name already in use.":"এই নাম ইতিমধ্যে ব্যৱহাৰ হৈছে।","Label":"নাম","Kind":"প্ৰকাৰ","Method":"পৰিশোধৰ পদ্ধতি",
    "Waived":"ৰেহাই","Pledge":"প্ৰতিশ্ৰুত ধন","Name":"নাম","Id":"আইডি","Date":"তাৰিখ","Reason":"কাৰণ"
  });
  Object.assign(assameseLabels, {
    "Reset all data":"সকলো হিচাপ ৰিছেট কৰক",
    "Undo reset":"পুৰণি হিচাপ ঘূৰাই আনক",
    "Cashbook reset":"হিচাপ ৰিছেট কৰা হ’ল",
    "Reset undone":"পুৰণি হিচাপ ঘূৰাই অনা হ’ল",
    "Archive all synced members, donations, payments and expenses. Totals will start at zero. Undo is available only until the next entry.":"ছিংক কৰা সকলো সদস্য, অনুদান, পৰিশোধ আৰু খৰচ সংৰক্ষণ কৰি হিচাপ শূন্যৰ পৰা আৰম্ভ কৰা হ’ব। নতুন তথ্য যোগ কৰাৰ আগলৈকেহে পুৰণি হিচাপ ঘূৰাই আনিব পাৰিব।",
    "Restore the last archived report?":"শেষৰ সংৰক্ষিত হিচাপ ঘূৰাই আনিবনে?",
    "Users, history and local drafts are kept.":"ব্যৱহাৰকাৰী, ইতিহাস আৰু স্থানীয় খচৰা সুৰক্ষিত থাকিব।",
    "Type to confirm":"নিশ্চিত কৰিবলৈ লিখক",
    "Refresh and review the current report.":"প্ৰতিবেদন পুনৰ লোড কৰি হিচাপ পৰীক্ষা কৰক।",
    "Review local drafts first.":"প্ৰথমে স্থানীয় খচৰাবোৰ পৰীক্ষা কৰক।"
  });
  const panel = $id("access-panel"), recovery = $id("recovery");
  const tabs = ["Activity history","Authorised users","Sync sessions","Security alerts","Backup & restore"];
  const rights = {add:"Add", edit:"Edit", delete:"Delete", refund:"Refund", waive:"Waive fee"};
  const when = value => new Date(value*1000).toLocaleString("en-IN", {
    timeZone:"Asia/Kolkata", day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"
  })+" IST";
  const group = (style,tag="div") => {
    const el=node(tag); el.className="audit-"+style; return el;
  };
  let key="", serial=0, data, tab=0, person="", sid="", limit=30, saving=false;
  const note=node("p");
  note.setAttribute("role","status");
  window.updateSyncPanel = enabled => {
    const next=enabled ? [activityToken,snapshot.revision,languagePicker.value].join("/") : "";
    if (!enabled) {
      serial++; key=""; data=null; person=sid=""; tab=0; limit=30;
      panel.replaceChildren(); panel.hidden=true; recovery.hidden=false;
      return;
    }
    if (next!==key) { key=next; refreshPanel(); }
  };
  async function refreshPanel(){
    if (!key) return;
    const requestId=++serial;
    panel.hidden=false;
    recovery.hidden=true;
    panel.replaceChildren(note);
    note.textContent=tr("Loading…");
    try {
      const result=await request("cashbook-access");
      if (serial!==requestId) return;
      data=result; note.textContent=""; renderPanel();
    } catch(e) {
      if (serial!==requestId) return;
      note.textContent=tr(e.message);
      panel.append(button("Refresh ↻",refreshPanel),button("Lock",lockActivity));
    }
  }
  window.refreshSyncPanel=refreshPanel;
  function select(index,id="",session=""){
    tab=index; person=id; sid=session; limit=30; note.textContent=""; renderPanel();
  }
  async function submit(payload){
    if (saving || !key) return;
    const grant=activityToken;
    saving=true;
    note.textContent=tr("Loading…");
    try {
      await request("cashbook-access",payload);
      if (grant===activityToken) await refreshPanel();
    } catch(e) {
      if (grant===activityToken) note.textContent=tr(e.message);
    } finally {saving=false;}
  }
  function editor(action,user){
    const form=group("form","form");
    form.append(node("strong",tr(action)));
    function input(label,secret){
      const field=node("input");
      field.type=secret?"password":"text"; field.required=true;
      field.maxLength=secret?6:60;
      field.autocomplete=secret?"new-password":"off";
      if(secret){field.inputMode="numeric";field.pattern="[0-9]{6}";}
      const box=node("label",tr(label)); box.append(field); form.append(box);
      return field;
    }
    const name=user?null:input("Name",false);
    const code=action==="Permissions"?null:input("Personal six-digit code",true);
    const choices=group("row");
    if(action!=="Reset code"){
      for(const [value,label] of Object.entries(rights)){
        const box=node("label"), tick=node("input");
        tick.type="checkbox"; tick.value=value;
        tick.checked=user?user.rights.includes(value):value==="add";
        box.append(tick,document.createTextNode(tr(label))); choices.append(box);
      }
      form.append(choices);
    }
    const save=node("button",tr("Save"));save.type="submit";save.className="primary";
    form.append(save,button("Cancel",()=>form.remove()));
    form.onsubmit=e=>{
      e.preventDefault();
      if(user && !confirm(tr("This signs the user out on all devices.")+" "+user.name)) return;
      submit({action,id:user?.id,name:name?.value,code:code?.value,
        rights:[...choices.querySelectorAll(":checked")].map(el=>el.value)});
      if(code) code.value="";
    };
    return form;
  }
  function users(list){
    function open(host,action,user){
      panel.querySelector(".audit-form")?.remove();
      const form=editor(action,user);host.append(form);form.querySelector("input").focus();
    }
    const add=group("add");
    add.append(button("+ Add user",()=>open(add,"Add user")));list.append(add);
    for(const u of data.users){
      const card=group("card"), owner=u.id==="sync-owner";
      const name=button(" ",()=>select(0,u.id));name.textContent=u.name;
      name.className="audit-name";
      card.append(name,node("small",tr(owner?"Owner":u.enabled?"Enabled":"Disabled")+" · "+
        (u.rights.map(r=>tr(rights[r])).join(", ")||tr("View only"))));
      if(!owner){
        const actions=group("row");
        for(const action of ["Permissions","Reset code",u.enabled?"Disable":"Enable","Force logout"]){
          actions.append(button(action,()=>{
            if(["Permissions","Reset code"].includes(action)) open(card,action,u);
            else if(confirm(tr(action)+" · "+u.name+"?")) submit({action,id:u.id});
          }));
        }
        card.append(actions);
      }
      list.append(card);
    }
  }
  const field = (k,v) => v==null?"—":["amount","pledge","waived"].includes(k)?money(v):String(v);
  function lines(e){
    const before=e.before||{}, after=e.after||{};
    return [...new Set([...Object.keys(before),...Object.keys(after)])]
      .filter(k=>!["createdAt","modifiedAt","modifiedBy","createdBy"].includes(k))
      .map(k=>{
        const a=field(k,before[k]), b=field(k,after[k]);
        return tr(k[0].toUpperCase()+k.slice(1))+" · "+(a===b?a:a+" → "+b);
      });
  }
  function summary(e){
    const amount=r=>field("amount",r?.amount);
    const row=e.after?.id?e.after:e.before;
    return [tr(({delete:"Delete",restore:"Restore",waive:"Fee waived",RemoveActivity:"Activity hidden"})[e.action]||e.action),tr(e.kind||""),row?.label||e.memberLabel||row?.reason||e.target,
      e.action==="waive"?money(row.waived):row?.amount!=null?amount(e.before)+" → "+amount(e.after):"",
      e.agent,e.device?.slice(-6),e.attempts?"× "+e.attempts:"",
      e.rights?[e.previous,e.rights].map(arr=>arr.map(r=>tr(rights[r])).join(", ")||"—").join(" → "):"",
      e.status?tr(e.status)+" · "+e.changes+" "+tr("changes"):"",
      e.end?when(e.end):e.expires?tr("Expires")+" "+when(e.expires):"",
      e.single?tr("One-time access"):""].filter(Boolean).join(" · ");
  }
  function eventCard(e){
    const card=group("card"), row=group("row");
    card.dataset.level=e.severity||"";
    const name=button(" ",()=>select(0,e.uid));name.textContent=e.actor;name.className="audit-name";
    row.append(name,node("small",when(e.at)));
    card.append(row);
    if(e.alert) card.append(node("b",tr(e.alert)));
    const caption=summary(e);
    if(e.before){
      const details=node("details");
      details.append(node("summary",caption));
      for(const line of lines(e)) details.append(node("div",line));
      card.append(details);
    } else card.append(node("div",caption));
    if(e.status) card.append(button("View changes",()=>select(0,e.uid,e.sessionId)));
    return card;
  }
  function resetControls(host) {
    const undo = data.canUndoReset;
    if (!undo && !snapshot.entries.length) return;
    const revision = snapshot.revision, grant = activityToken;
    const word = undo ? "RESTORE" : "RESET";
    const title = undo ? "Undo reset" : "Reset all data";
    const box = node("details");
    box.className = "cashbook-reset";
    box.append(node("summary",tr(title)));
    const warning = tr(undo ? "Restore the last archived report?" :
      "Archive all synced members, donations, payments and expenses. Totals will start at zero. Undo is available only until the next entry.");
    box.append(node("p",warning),node("p",tr("Users, history and local drafts are kept.")));
    const form = node("form");
    function field(label,type) {
      const wrap=node("label",label), input=node("input");
      input.type=type;
      input.required=true;
      input.autocomplete="off";
      input.maxLength=128;
      wrap.append(input);
      form.append(wrap);
      return input;
    }
    const password=field(tr("Special password"),"password");
    const confirmWord=field(tr("Type to confirm")+" · "+word,"text");
    confirmWord.pattern=word;
    const submit=node("button",tr(title));
    submit.type="submit";
    const error=node("p");
    error.setAttribute("role","alert");
    form.append(submit,error);
    box.append(form);
    host.append(box);
    box.ontoggle=()=>{if(!box.open) form.reset();};
    form.onsubmit=async event=>{
      event.preventDefault();
      if (busy || saving || !active() || grant!==activityToken || confirmWord.value!==word) return;
      if (drafts().length) { error.textContent=tr("Review local drafts first."); return; }
      if (!confirm(warning)) return;
      submit.disabled=true;
      setBusy(true);
      try {
        const result=await request("cashbook-reset",{password:password.value,confirmation:word,revision});
        if (grant===activityToken && active()) {
          accept(result);
          message(undo ? "Reset undone" : "Cashbook reset");
        } else await refresh();
      } catch(e) {
        if (grant===activityToken) error.textContent=tr(e.message);
        else message(e.message);
      } finally {
        form.reset();
        submit.disabled=false;
        setBusy(false);
      }
    };
  }
  function renderPanel(){
    if(!data)return;
    const nav=group("row"), actions=group("row"), list=group("list");
    tabs.forEach((label,i)=>{
      const link=button(label,()=>select(i));
      link.setAttribute("aria-pressed",String(i===tab));
      if(i===3 && data.alerts.length) link.append(" ("+data.alerts.length+")");
      nav.append(link);
    });
    recovery.hidden=tab!==4;
    panel.replaceChildren(nav,actions,note,list);
    if(tab===4){resetControls(list);if(!deletedOnly()) $id("activity-deleted").click();return;}
    actions.append(button("Refresh ↻",refreshPanel),button("Lock",lockActivity));
    if(tab===1){users(list);return;}
    const rows=tab===2?data.sessions:data.events.filter(e=>
      (!person||e.uid===person)&&(!sid||e.sessionId===sid)&&(tab!==3||e.alert));
    if(person) actions.append(button((rows[0]?.actor||tr("All changes"))+" ×",()=>select(0)));
    if(!rows.length){list.append(node("p",tr("No matches")));return;}
    actions.append(button("Private PDF",async()=>{
      const current=key;
      if(!confirm(tr("Save private activity on this device?"))) return;
      try {await exportAudit(rows,()=>current===key && active());}
      catch(e){if(current===key)note.textContent=tr(e.message);}
    }));
    for(const row of rows.slice(0,limit)) list.append(eventCard(row));
    if(rows.length>limit)list.append(button("Load more",()=>{limit+=30;renderPanel();}));
  }
  async function exportAudit(rows,valid){
    const heading=tr(tabs[tab]);
    const pdf=await window.PDFLib.PDFDocument.create();
    await document.fonts.load("12px Assamese","অসমীয়া");
    const page=node("canvas");page.width=1190;page.height=1684;
    const ctx=page.getContext("2d");ctx.scale(2,2);
    let y=0,n=0;
    function start(){
      ctx.fillStyle="#fff";ctx.fillRect(0,0,595,842);
      ctx.fillStyle="#105548";ctx.font="bold 16px system-ui, Assamese";
      ctx.fillText("Jalsa   /   "+heading,32,40);
      ctx.font="11px system-ui, Assamese";
      ctx.fillText("PRIVATE    ·    "+when(Date.now()/1000)+"    ·    "+(++n),32,816);
      y=70;
    }
    async function finish(){
      const img=await pdf.embedJpg(page.toDataURL("image/jpeg",.91));
      pdf.addPage([595,842]).drawImage(img,{width:595,height:842});
    }
    start();
    for(const e of rows){
      if(!valid())return;
      if(y>728){await finish();start();}
      const title=e.actor+"    ·    "+when(e.at);
      for(const [i,line] of [title,[tr(e.alert||""),summary(e)].filter(Boolean).join(" · "),...lines(e)].entries()){
        let text="";
        ctx.font=(i===0?"bold 11":"10")+"px system-ui, Assamese";
        ctx.fillStyle=i===0?"#105548":"#263b36";
        for(const part of line.split(/(\s+)/)){
          if(ctx.measureText(text+part).width>520 && text){
            ctx.fillText(text,32,y,526);text="";y+=16;
            if(y>780){const font=ctx.font;await finish();start();ctx.font=font;ctx.fillStyle="#263b36";}
          }
          text+=part;
        }
        ctx.fillText(text,32,y,526);y+=16;
        if(y>780){const font=ctx.font;await finish();start();ctx.font=font;ctx.fillStyle="#263b36";}
      }
      y+=10;
    }
    if(y>70)await finish();
    const bytes=await pdf.save();
    if(!valid())return;
    const a=node("a");a.href=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    a.download="jalsa-private-activity-"+today()+".pdf";a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
})();
