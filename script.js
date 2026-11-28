const GAS_API_URL = "https://script.google.com/macros/s/AKfycbz2tchscNXI4YI4KKOH71U9nbmf_GLtonxg7Abk9Z-loxqrmnGKab_SFtFPU-caA3e8/exec";
const FAVORITES_KEY = "hosonglink:favorites:v1";
const DEFAULT_CATEGORIES = ["ตรวจสอบความพร้อมใช้","งานพยาบาล","ผู้ช่วยเหลือคนไข้","อื่นๆ ทั่วไป"];
let allAppsData = [], categories = [...DEFAULT_CATEGORIES], isAdmin = false;
let currentCategory = "ทั้งหมด", currentView = "all", currentSearchQuery = "";
let toastTimer;

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("searchInput").addEventListener("input", e => { currentSearchQuery = e.target.value.trim().toLocaleLowerCase("th"); renderApps(); });
  document.getElementById("adminToggleBtn").addEventListener("click", toggleAdminLogin);
  document.getElementById("appForm").addEventListener("submit", saveApp);
  document.getElementById("categoryForm").addEventListener("submit", addCategory);
  document.getElementById("retryBtn").addEventListener("click", fetchApps);
  document.getElementById("clearFilters").addEventListener("click", clearFilters);
  document.getElementById("cancelEdit").addEventListener("click", resetAppForm);
  document.querySelectorAll(".view-btn").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
  document.querySelectorAll(".admin-tab").forEach(b => b.addEventListener("click", () => setAdminTab(b.dataset.tab)));
  fetchApps();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);
});

function getFavorites(){ try { return new Set(JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]").map(String)); } catch { return new Set(); } }
function saveFavorites(set){ localStorage.setItem(FAVORITES_KEY, JSON.stringify([...set])); }
function escapeHtml(value){ return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function safeUrl(value){ try { const u = new URL(value); return ["https:","http:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } }
const GAS_BRIDGE_ORIGIN = "https://priest-swdcph.github.io";
let gasBridgeFrame = null, gasBridgeReady = null, gasBridgeSeq = 0;
const gasBridgePending = new Map();
function ensureGasBridge(){
  if(gasBridgeReady)return gasBridgeReady;
  gasBridgeReady=new Promise((resolve,reject)=>{
    const frame=document.createElement("iframe");
    frame.title="HosongLink secure data connection";
    frame.setAttribute("aria-hidden","true");
    frame.style.cssText="position:absolute;width:1px;height:1px;left:-9999px;border:0";
    frame.src=GAS_API_URL+"?action=bridge";
    gasBridgeFrame=frame;
    const timeout=setTimeout(()=>reject(new Error("เชื่อมต่อ Google Apps Script ไม่สำเร็จ กรุณาตรวจสอบการ Deploy และอนุญาต iframe")),20000);
    frame.addEventListener("load",()=>{ /* bridge-ready message resolves the handshake */ });
    window.addEventListener("message",function onBridgeMessage(event){
      // The bridge document can be served from a randomized googleusercontent
      // origin; authenticate it by the exact iframe window, not a fixed origin.
      if(!gasBridgeFrame||event.source!==gasBridgeFrame.contentWindow)return;
      const msg=event.data||{};
      if(msg.source!=="hosonglink-gas-bridge")return;
      if(msg.type==="ready"){clearTimeout(timeout);resolve();return;}
      const pending=gasBridgePending.get(msg.id);
      if(!pending)return;
      gasBridgePending.delete(msg.id);
      clearTimeout(pending.timer);
      msg.error?pending.reject(new Error(msg.error)):pending.resolve(msg.result);
    });
    document.body.appendChild(frame);
  });
  return gasBridgeReady;
}
async function gasBridgeCall(action,payload){
  await ensureGasBridge();
  return new Promise((resolve,reject)=>{
    const id="hl-"+(++gasBridgeSeq)+"-"+Date.now();
    const timer=setTimeout(()=>{gasBridgePending.delete(id);reject(new Error("หมดเวลารอการตอบกลับจาก Google Apps Script"));},30000);
    gasBridgePending.set(id,{resolve,reject,timer});
    gasBridgeFrame.contentWindow.postMessage({source:"hosonglink-parent",id,action,payload:payload||null},"*");
  });
}
async function apiGet(query=""){return gasBridgeCall(query==="action=auth"?"auth":"get",null);}
async function apiPost(payload){return gasBridgeCall("post",payload);}
async function fetchApps(){
  show("loadingIndicator",true); show("errorPanel",false); show("appGrid",false);
  try{
    const result=await apiGet(); if(result.status!=="success") throw new Error(result.message||"โหลดข้อมูลไม่สำเร็จ");
    allAppsData=Array.isArray(result.data)?result.data:[];
    categories=Array.isArray(result.categories)&&result.categories.length?result.categories:unique([...DEFAULT_CATEGORIES,...allAppsData.map(a=>a.category)]);
    show("loadingIndicator",false); show("appGrid",true); renderCategoryNav(); renderApps(); renderAdmin();
  }catch(err){ show("loadingIndicator",false); show("errorPanel",true); document.getElementById("errorMessage").textContent=err.message||"ตรวจสอบการเชื่อมต่อแล้วลองใหม่"; }
}
function show(id,visible){ document.getElementById(id).hidden=!visible; }
function unique(values){return [...new Set(values.map(v=>String(v||"").trim()).filter(Boolean))];}
function renderCategoryNav(){
  const nav=document.getElementById("categoryFilter");
  nav.innerHTML=["ทั้งหมด",...categories].map(c=>'<button class="category-chip '+(currentCategory===c?"active":"")+'" data-category="'+escapeHtml(c)+'">'+escapeHtml(c)+'</button>').join("");
  nav.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{currentCategory=b.dataset.category;renderCategoryNav();renderApps();}));
  const select=document.getElementById("appCategory");
  const old=select.value; select.innerHTML=categories.map(c=>'<option value="'+escapeHtml(c)+'">'+escapeHtml(c)+'</option>').join("");
  if(categories.includes(old)) select.value=old;
}
function setView(view){currentView=view;document.querySelectorAll(".view-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===view));renderApps();}
function renderAppCard(app,favs){
  const icon=safeUrl(app.icon),link=safeUrl(app.link),isFav=favs.has(String(app.row));
  const admin=isAdmin?'<div class="admin-card-actions"><button class="mini-action" data-edit="'+escapeHtml(app.row)+'">แก้ไข</button><button class="mini-action delete" data-delete="'+escapeHtml(app.row)+'">ลบ</button></div>':"";
  return '<article class="app-card"><a href="'+(link||"#")+'" '+(link?'target="_blank" rel="noopener noreferrer"':'aria-disabled="true"')+' class="app-open" style="display:flex;flex-direction:column;align-items:center;text-decoration:none;color:inherit;width:100%"><div class="app-icon-wrap">'+(icon?'<img class="app-icon" src="'+escapeHtml(icon)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';this.nextElementSibling.hidden=false"><span class="app-icon-fallback" hidden>'+escapeHtml(String(app.name||"A").charAt(0))+'</span>':'<span class="app-icon-fallback">'+escapeHtml(String(app.name||"A").charAt(0))+'</span>')+'</div><span class="app-name">'+escapeHtml(app.name)+'</span><span class="app-category">'+escapeHtml(app.category)+'</span></a><button class="favorite-button '+(isFav?"active":"")+'" data-favorite="'+escapeHtml(app.row)+'" aria-label="'+(isFav?"นำออกจากรายการโปรด":"เพิ่มในรายการโปรด")+'" title="รายการโปรด">'+(isFav?"★":"☆")+'</button>'+admin+'</article>';
}
function renderAppGroup(title,items,favs,isFavoriteGroup=false){
  if(!items.length)return "";
  return '<section class="app-group'+(isFavoriteGroup?' favorite-group':'')+'"><div class="group-heading"><div class="group-title-wrap"><span class="group-marker'+(isFavoriteGroup?' favorite-marker':'')+'">'+(isFavoriteGroup?'★':'')+'</span><h3 class="group-title">'+escapeHtml(title)+'</h3><span class="group-badge">'+(isFavoriteGroup?'รายการโปรด':'หมวดหมู่')+'</span></div><span class="group-count">'+items.length+' รายการ</span></div><div class="app-grid">'+items.map(app=>renderAppCard(app,favs)).join("")+'</div></section>';
}
function renderApps(){
  const favs=getFavorites();
  const matches=allAppsData.filter(a=>(currentCategory==="ทั้งหมด"||a.category===currentCategory)&&(!currentSearchQuery||[a.name,a.category].some(v=>String(v||"").toLocaleLowerCase("th").includes(currentSearchQuery))));
  const favorites=matches.filter(a=>favs.has(String(a.row)));
  const remaining=currentView==="favorites"?[]:matches.filter(a=>!favs.has(String(a.row)));
  const groups=[];
  if(currentView!=="all"||favorites.length)groups.push(renderAppGroup("รายการโปรด",favorites,favs,true));
  if(currentView!=="favorites"){
    categories.forEach(category=>{
      if(currentCategory!=="ทั้งหมด"&&category!==currentCategory)return;
      const items=remaining.filter(a=>a.category===category);
      if(items.length)groups.push(renderAppGroup(category,items,favs,false));
    });
    const uncategorized=remaining.filter(a=>!categories.includes(a.category));
    if(uncategorized.length)groups.push(renderAppGroup("อื่นๆ",uncategorized,favs,false));
  }
  document.getElementById("totalApps").textContent=allAppsData.length;
  document.getElementById("favoriteCount").textContent=favs.size;
  document.getElementById("categoryCount").textContent=categories.length;
  document.getElementById("resultCount").textContent="แสดง "+matches.length+" จาก "+allAppsData.length+" รายการ";
  document.getElementById("appGrid").innerHTML=groups.join("");
  show("emptyState",matches.length===0);
  document.querySelectorAll("[data-favorite]").forEach(b=>b.addEventListener("click",()=>toggleFavorite(b.dataset.favorite)));
  document.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editApp(b.dataset.edit)));
  document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteApp(b.dataset.delete)));
}
function toggleFavorite(row){const favs=getFavorites(),key=String(row);favs.has(key)?favs.delete(key):favs.add(key);saveFavorites(favs);renderApps();}
function clearFilters(){currentCategory="ทั้งหมด";currentView="all";currentSearchQuery="";document.getElementById("searchInput").value="";setView("all");renderCategoryNav();renderApps();}
async function toggleAdminLogin(){
  if(isAdmin){isAdmin=false;show("adminPanel",false);document.getElementById("adminToggleBtn").classList.remove("admin-active");renderApps();toast("ออกจากโหมดผู้ดูแลแล้ว");return;}
  try{
    const auth=await apiGet("action=auth");
    // Detect an outdated Apps Script deployment that does not yet expose the auth response.
    if(typeof auth.authenticated!=="boolean" || typeof auth.isAdmin!=="boolean"){
      toast("ระบบยืนยันตัวตนฝั่ง Apps Script ยังเป็นเวอร์ชันเก่า กรุณาอัปเดตและ Deploy GAS เวอร์ชันใหม่");
      console.error("Invalid auth response. Expected {authenticated,isAdmin,email}; received:",auth);
      return;
    }
    if(!auth.authenticated){toast("ไม่พบอีเมลบัญชี Google จาก Apps Script กรุณาตรวจสอบการตั้งค่า Deploy: Execute as ผู้ใช้ที่เข้าถึงเว็บแอป");return;}
    if(!auth.isAdmin){toast("บัญชี Google นี้ไม่มีสิทธิ์ผู้ดูแล");return;}
    isAdmin=true;show("adminPanel",true);document.getElementById("adminToggleBtn").classList.add("admin-active");renderApps();renderAdmin();document.getElementById("adminPanel").scrollIntoView({behavior:"smooth",block:"start"});toast("ยืนยันผู้ดูแล: "+auth.email);
  }catch(err){toast("ตรวจสอบสิทธิ์ไม่สำเร็จ: "+err.message);}
}
function setAdminTab(tab){document.querySelectorAll(".admin-tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));show("appsAdmin",tab==="apps");show("categoriesAdmin",tab==="categories");}
function renderAdmin(){
  if(!isAdmin)return;
  renderCategoryNav();document.getElementById("adminAppList").innerHTML=allAppsData.map(a=>'<div class="admin-list-row"><img src="'+escapeHtml(safeUrl(a.icon)||"./icon.png")+'" alt=""><span class="row-name">'+escapeHtml(a.name)+'<small>'+escapeHtml(a.category)+'</small></span><div class="row-actions"><button class="mini-action" data-edit="'+escapeHtml(a.row)+'">แก้ไข</button><button class="mini-action delete" data-delete="'+escapeHtml(a.row)+'">ลบ</button></div></div>').join("")||'<small>ยังไม่มีแอปพลิเคชัน</small>';
  document.getElementById("adminCategoryList").innerHTML=categories.map(c=>'<div class="category-admin-row"><span>'+escapeHtml(c)+'</span><small>'+allAppsData.filter(a=>a.category===c).length+' แอป</small><button data-rename-category="'+escapeHtml(c)+'">เปลี่ยนชื่อ</button><button class="delete" data-delete-category="'+escapeHtml(c)+'">ลบ</button></div>').join("");
  document.querySelectorAll("#adminAppList [data-edit]").forEach(b=>b.addEventListener("click",()=>editApp(b.dataset.edit)));
  document.querySelectorAll("#adminAppList [data-delete]").forEach(b=>b.addEventListener("click",()=>deleteApp(b.dataset.delete)));
  document.querySelectorAll("[data-rename-category]").forEach(b=>b.addEventListener("click",()=>renameCategory(b.dataset.renameCategory)));
  document.querySelectorAll("[data-delete-category]").forEach(b=>b.addEventListener("click",()=>removeCategory(b.dataset.deleteCategory)));
}
function editApp(row){const a=allAppsData.find(x=>String(x.row)===String(row));if(!a)return;document.getElementById("editRow").value=a.row;document.getElementById("appName").value=a.name||"";document.getElementById("appCategory").value=a.category||categories[0];document.getElementById("appIcon").value=a.icon||"";document.getElementById("appLink").value=a.link||"";document.getElementById("formTitle").textContent="แก้ไขแอปพลิเคชัน";document.getElementById("submitBtn").textContent="บันทึกการแก้ไข";show("cancelEdit",true);document.getElementById("appForm").scrollIntoView({behavior:"smooth",block:"center"});}
function resetAppForm(){document.getElementById("appForm").reset();document.getElementById("editRow").value="";document.getElementById("formTitle").textContent="เพิ่มแอปพลิเคชัน";document.getElementById("submitBtn").textContent="บันทึกแอป";show("cancelEdit",false);}
async function saveApp(e){e.preventDefault();const row=document.getElementById("editRow").value;const data={name:document.getElementById("appName").value.trim(),category:document.getElementById("appCategory").value,icon:document.getElementById("appIcon").value.trim(),link:document.getElementById("appLink").value.trim()};if(!safeUrl(data.icon)||!safeUrl(data.link)){toast("กรุณาระบุ URL ที่ถูกต้อง");return;}await runAdminAction(row?{action:"update",row:Number(row),data}:{action:"add",data},row?"แก้ไขแอปสำเร็จ":"เพิ่มแอปสำเร็จ",resetAppForm);}
async function deleteApp(row){if(!confirm("ยืนยันลบแอปพลิเคชันรายการนี้?"))return;await runAdminAction({action:"delete",row:Number(row)},"ลบแอปสำเร็จ");}
async function addCategory(e){e.preventDefault();const name=document.getElementById("newCategory").value.trim();if(!name)return;if(categories.some(c=>c.toLocaleLowerCase("th")===name.toLocaleLowerCase("th"))){toast("มีหมวดหมู่นี้อยู่แล้ว");return;}await runAdminAction({action:"addCategory",name},"เพิ่มหมวดหมู่สำเร็จ",()=>document.getElementById("categoryForm").reset());}
async function renameCategory(oldName){const name=prompt("ระบุชื่อหมวดหมู่ใหม่",oldName);if(!name||name.trim()===oldName)return;await runAdminAction({action:"renameCategory",oldName,name:name.trim()},"เปลี่ยนชื่อหมวดหมู่สำเร็จ");}
async function removeCategory(name){const count=allAppsData.filter(a=>a.category===name).length;if(count&&!confirm("หมวดหมู่นี้มี "+count+" แอป ระบบจะย้ายรายการเหล่านี้ไปยังหมวดหมู่แรกที่เหลืออยู่ ต้องการดำเนินการต่อหรือไม่?"))return;if(!count&&!confirm("ยืนยันลบหมวดหมู่ "+name+" ?"))return;await runAdminAction({action:"deleteCategory",name},"ลบหมวดหมู่สำเร็จ");}
async function runAdminAction(payload,message,after){try{const r=await apiPost(payload);if(r.status!=="success")throw new Error(r.message||"บันทึกไม่สำเร็จ");allAppsData=r.data||allAppsData;categories=r.categories||unique([...categories,...allAppsData.map(a=>a.category)]);renderCategoryNav();renderApps();renderAdmin();if(after)after();toast(message);}catch(err){toast("เกิดข้อผิดพลาด: "+err.message);}}
function toast(message){const el=document.getElementById("toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2600);}
