import { useEffect, useMemo, useState, useCallback, useRef } from "react";

// ── Constants ───────────────────────────────────────────────────────
const ADMIN_PASSWORD = "inde2303";
const EMPLOYEE_CODE  = "inde3202";

const STATUS_OPTIONS = [
  "Fabric Pending","Waiting For Cutting","Cutting","On Line","Checking","Packing","Ready To Ship",
];
const STATUS_ORDER = Object.fromEntries(STATUS_OPTIONS.map((s, i) => [s, i]));

const ACCESSORY_OPTIONS = [
  "overlockThread","mainLabel","sizeLabel","hangtag",
  "careLabel","shippingBag","tissuePaper","styleInformationSticker","buttons",
];
const ACCESSORY_LABELS = {
  overlockThread:"Overlock Thread", mainLabel:"Main Label", sizeLabel:"Size Label",
  hangtag:"Hangtag", careLabel:"Care Label", shippingBag:"Shipping Bag",
  tissuePaper:"Tissue Paper", styleInformationSticker:"Style Info Sticker",
  buttons:"Buttons",
};

const BUTTON_SIZES = ["10mm","12mm","14mm","16mm","18mm","20mm","22mm","24mm","Other"];
const BUTTON_TYPES = ["2-hole","4-hole","Shank","Snap","Toggle","Hook & Eye","Other"];
const BUTTON_MATERIALS = ["Plastic","Metal","Pearl","Wood","Horn","Corozo","Resin","Other"];

// Updated inventory items with corrected reorder limits
// fabricTotal has no reorder limit (set to Infinity / not shown as low)
const INVENTORY_ITEMS = [
  { key:"overlockThread", label:"Overlock Thread", unit:"cones",   reorder:200   },
  { key:"mainLabel",      label:"Main Labels",     unit:"pcs",     reorder:10000 },
  { key:"sizeLabel",      label:"Size Labels",     unit:"pcs",     reorder:10000 },
  { key:"hangtag",        label:"Hangtags",        unit:"pcs",     reorder:10000 },
  { key:"careLabel",      label:"Care Labels",     unit:"pcs",     reorder:10000 },
  { key:"shippingBag",    label:"Shipping Bags",   unit:"pcs",     reorder:10000 },
  { key:"tissuePaper",    label:"Tissue Paper",    unit:"sheets",  reorder:10000 },
  { key:"styleInformationSticker", label:"Style Info Stickers", unit:"pcs", reorder:10000 },
  { key:"buttons",        label:"Buttons",         unit:"pcs",     reorder:5000  },
  { key:"fabricTotal",    label:"Total Fabric",    unit:"m",       reorder:null  }, // no limit
];

const STATUS_COLORS = {
  "Fabric Pending":     { bg:"#FEF3C7", text:"#92400E", dot:"#F59E0B", border:"#FDE68A" },
  "Waiting For Cutting":{ bg:"#FFF7ED", text:"#C2410C", dot:"#FB923C", border:"#FED7AA" },
  "Cutting":            { bg:"#DBEAFE", text:"#1E40AF", dot:"#3B82F6", border:"#BFDBFE" },
  "On Line":       { bg:"#D1FAE5", text:"#065F46", dot:"#10B981", border:"#A7F3D0" },
  "Checking":      { bg:"#EDE9FE", text:"#5B21B6", dot:"#8B5CF6", border:"#DDD6FE" },
  "Packing":       { bg:"#FCE7F3", text:"#9D174D", dot:"#EC4899", border:"#FBCFE8" },
  "Ready To Ship": { bg:"#D1FAE5", text:"#065F46", dot:"#059669", border:"#A7F3D0" },
};

const STORAGE_KEY   = "jamx-tracker-v3";

// Parse a quantity string like "500 pcs", "40 cones", "500 sheets" → number
function parseQty(str) {
  if (!str) return 0;
  const n = parseInt(str);
  return isNaN(n) ? 0 : n;
}

// Derive inventory totals from all submitted styles
function deriveInventory(orders) {
  const totals = Object.fromEntries(INVENTORY_ITEMS.map(i=>[i.key, 0]));
  orders.forEach(o => {
    if (!o.submitted) return;
    ACCESSORY_OPTIONS.forEach(key => {
      totals[key] = (totals[key]||0) + parseQty(o.accessories[key]);
    });
    totals.fabricTotal = (totals.fabricTotal||0) + Number(o.orderedQty||0);
  });
  return totals;
}

// ── Helpers ─────────────────────────────────────────────────────────
const createPO = (poNumber) => ({
  id: `po${Date.now()}${Math.floor(Math.random()*9999)}`,
  poNumber,
  buyer: "",
  deliveryDate: "",
  notes: "",
  createdAt: new Date().toISOString(),
});

const createStyle = (styleNumber, poId="") => ({
  id: `s${Date.now()}${Math.floor(Math.random()*9999)}`,
  styleNumber, poId, fabric:"", orderedQty:0, usedQty:0, avgPerGarment:"", garmentQty:"",
  currentStatus:"Fabric Pending", submitted:false,
  fabricSubmitted:false, accessoriesSubmitted:false,
  productionDates:{
    cutting:  { start:"", completed:"", locked:false },
    stitching:{ start:"", completed:"", locked:false },
    packing:  { start:"", completed:"", locked:false },
  },
  orderedBy:"", orderDate:"", receivedBy:"", receivedDate:"",
  accessories: Object.fromEntries(ACCESSORY_OPTIONS.map(k=>[k,""])),
  accessoryNotes: Object.fromEntries(ACCESSORY_OPTIONS.map(k=>[k,""])),
  buttonDetails: { size:"", type:"", material:"", color:"", finish:"" },
  notes:"",
  createdAt: new Date().toISOString(),
});

const DEFAULT_POS = [{
  id:"po1001", poNumber:"PO-2026-001", buyer:"Sample Buyer", deliveryDate:"2026-06-30",
  notes:"First sample PO", createdAt:"2026-05-01T00:00:00.000Z",
}];

const DEFAULT_ORDERS = [{
  ...createStyle("IV-1000","po1001"), id:"s1000", fabric:"Cotton Twill",
  orderedQty:500, usedQty:320, avgPerGarment:1.6, garmentQty:200, currentStatus:"Cutting",
  submitted:true, fabricSubmitted:true,
  orderedBy:"Rahul", orderDate:"2026-05-01",
  receivedBy:"Amit", receivedDate:"2026-05-04",
  accessories:{
    overlockThread:"40 cones", mainLabel:"500 pcs", sizeLabel:"500 pcs",
    hangtag:"500 pcs", careLabel:"500 pcs", shippingBag:"500 pcs",
    tissuePaper:"500 sheets", styleInformationSticker:"500 pcs", buttons:"500 pcs",
  },
  accessoryNotes: Object.fromEntries(ACCESSORY_OPTIONS.map(k=>[k,""])),
  buttonDetails:{ size:"14mm", type:"4-hole", material:"Pearl", color:"White", finish:"Matte" },
  createdAt:"2026-05-01T00:00:00.000Z",
}];

// ── Persistent Storage (window.storage API for Netlify/Claude artifacts) ──
async function loadShared() {
  try {
    const r = await window.storage.get(STORAGE_KEY, true);
    if (r?.value) return JSON.parse(r.value);
  } catch(_) {}
  return null;
}
async function saveShared(orders, pos, counter) {
  try {
    await window.storage.set(STORAGE_KEY, JSON.stringify({ orders, pos, counter }), true);
  } catch(_) {}
}
// ── Utilities ────────────────────────────────────────────────────────
const daysBetween = (a, b) => {
  if (!a || !b) return null;
  return Math.round((new Date(b) - new Date(a)) / (1000*60*60*24));
};
const formatDate = (d) => {
  if (!d) return "—";
  return new Date(d+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"2-digit"});
};
const stageProgress = (item) => {
  const stages = ["cutting","stitching","packing"];
  const done = stages.filter(s => item.productionDates[s].completed).length;
  return Math.round((done / stages.length) * 100);
};

// ── Login Gate ───────────────────────────────────────────────────────
function LoginGate({ onLogin }) {
  const [mode, setMode] = useState(null);
  const [code, setCode] = useState("");
  const [err, setErr]   = useState(false);
  const ref = useRef();
  useEffect(() => { if (mode) setTimeout(() => ref.current?.focus(), 50); }, [mode]);

  const attempt = () => {
    if (mode==="employee" && code===EMPLOYEE_CODE) { onLogin("employee"); return; }
    if (mode==="admin"    && code===ADMIN_PASSWORD) { onLogin("admin"); return; }
    setErr(true); setCode(""); setTimeout(() => setErr(false), 2000);
  };

  return (
    <div style={{minHeight:"100vh",background:"linear-gradient(135deg,#0F172A 0%,#1E293B 60%,#0F172A 100%)",
      display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Sans',-apple-system,sans-serif",padding:16}}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700;800&display=swap');*{box-sizing:border-box;margin:0;padding:0;}`}</style>
      <div style={{width:"100%",maxWidth:400}}>
        <div style={{textAlign:"center",marginBottom:36}}>
          <div style={{width:72,height:72,background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.12)",
            borderRadius:22,margin:"0 auto 18px",display:"flex",alignItems:"center",justifyContent:"center",fontSize:32}}>🏭</div>
          <div style={{fontSize:22,fontWeight:800,color:"#fff",letterSpacing:"-0.5px"}}>Inde En Vogue</div>
          <div style={{fontSize:12,color:"#64748B",marginTop:4,fontWeight:600,textTransform:"uppercase",letterSpacing:"0.1em"}}>Inventory Tracker</div>
        </div>

        {!mode && (
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <p style={{textAlign:"center",fontSize:13,color:"#64748B",marginBottom:4,fontWeight:600}}>Select your role to continue</p>
            <button onClick={()=>setMode("employee")} style={{
              background:"#fff",border:"none",borderRadius:18,padding:"20px 24px",cursor:"pointer",
              display:"flex",alignItems:"center",gap:16,textAlign:"left"}}>
              <div style={{width:44,height:44,background:"#EFF6FF",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>👷</div>
              <div>
                <div style={{fontWeight:800,fontSize:15,color:"#111827"}}>Employee</div>
                <div style={{fontSize:12,color:"#6B7280",marginTop:2}}>Add styles, fill in data & submit</div>
              </div>
              <span style={{marginLeft:"auto",color:"#9CA3AF",fontSize:18}}>›</span>
            </button>
            <button onClick={()=>setMode("admin")} style={{
              background:"rgba(255,255,255,0.06)",border:"1px solid rgba(255,255,255,0.1)",borderRadius:18,padding:"20px 24px",cursor:"pointer",
              display:"flex",alignItems:"center",gap:16,textAlign:"left"}}>
              <div style={{width:44,height:44,background:"rgba(251,191,36,0.15)",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>🔐</div>
              <div>
                <div style={{fontWeight:800,fontSize:15,color:"#fff"}}>Admin</div>
                <div style={{fontSize:12,color:"#64748B",marginTop:2}}>Full access including edit & inventory</div>
              </div>
              <span style={{marginLeft:"auto",color:"#475569",fontSize:18}}>›</span>
            </button>
          </div>
        )}

        {mode && (
          <div style={{background:"#fff",borderRadius:22,padding:28,boxShadow:"0 24px 64px rgba(0,0,0,0.4)"}}>
            <button onClick={()=>{setMode(null);setCode("");setErr(false);}}
              style={{background:"none",border:"none",cursor:"pointer",color:"#9CA3AF",fontSize:13,fontWeight:700,marginBottom:18,display:"flex",alignItems:"center",gap:4,padding:0}}>
              ‹ Back
            </button>
            <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:20}}>
              <div style={{fontSize:28}}>{mode==="employee"?"👷":"🔐"}</div>
              <div>
                <div style={{fontWeight:800,fontSize:18,color:"#111827"}}>{mode==="employee"?"Employee Login":"Admin Login"}</div>
                <div style={{fontSize:12,color:"#9CA3AF",marginTop:2}}>{mode==="employee"?"Enter the shared employee code":"Enter the admin password"}</div>
              </div>
            </div>
            <input ref={ref} type="password" value={code}
              onChange={e=>{setCode(e.target.value);setErr(false);}}
              onKeyDown={e=>e.key==="Enter"&&attempt()}
              placeholder={mode==="employee"?"Employee code…":"Admin password…"}
              style={{width:"100%",padding:"13px 16px",
                border:`2px solid ${err?"#EF4444":"#E5E7EB"}`,borderRadius:12,
                fontSize:15,outline:"none",fontWeight:600,
                background:err?"#FEF2F2":"#F9FAFB",color:"#111827",transition:"border 0.2s"}}/>
            {err && <div style={{color:"#EF4444",fontSize:12,fontWeight:700,marginTop:8,textAlign:"center"}}>
              Incorrect {mode==="employee"?"code":"password"} — try again
            </div>}
            <button onClick={attempt} style={{
              width:"100%",marginTop:14,padding:"13px 0",borderRadius:12,border:"none",
              background:"#111827",color:"#fff",fontWeight:800,fontSize:15,cursor:"pointer"}}>
              {mode==="employee"?"Enter as Employee":"Unlock Admin"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Admin Upgrade Modal ──────────────────────────────────────────────
function AdminUpgradeModal({ onClose, onLogin }) {
  const [pw, setPw]   = useState("");
  const [err, setErr] = useState(false);
  const ref = useRef();
  useEffect(() => { ref.current?.focus(); }, []);
  const attempt = () => {
    if (pw===ADMIN_PASSWORD) { onLogin(); onClose(); }
    else { setErr(true); setPw(""); setTimeout(()=>setErr(false),2000); }
  };
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:1000,backdropFilter:"blur(4px)"}}>
      <div style={{background:"#fff",borderRadius:24,padding:32,width:340,boxShadow:"0 20px 60px rgba(0,0,0,0.3)"}}>
        <div style={{textAlign:"center",marginBottom:24}}>
          <div style={{width:56,height:56,background:"#111827",borderRadius:16,margin:"0 auto 16px",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24}}>🔐</div>
          <div style={{fontWeight:800,fontSize:20,color:"#111827"}}>Switch to Admin</div>
          <div style={{fontSize:13,color:"#6B7280",marginTop:4}}>Enter admin password to upgrade access</div>
        </div>
        <input ref={ref} type="password" value={pw} onChange={e=>{setPw(e.target.value);setErr(false);}}
          onKeyDown={e=>e.key==="Enter"&&attempt()} placeholder="Admin password…"
          style={{width:"100%",padding:"12px 16px",border:`2px solid ${err?"#EF4444":"#E5E7EB"}`,borderRadius:12,
            fontSize:15,outline:"none",fontWeight:600,background:err?"#FEF2F2":"#fff",color:"#111827"}}/>
        {err && <div style={{color:"#EF4444",fontSize:12,fontWeight:600,marginTop:8,textAlign:"center"}}>Incorrect password</div>}
        <div style={{display:"flex",gap:10,marginTop:16}}>
          <button onClick={onClose} style={{flex:1,padding:"11px 0",borderRadius:12,border:"1px solid #E5E7EB",background:"#F9FAFB",fontWeight:700,fontSize:14,cursor:"pointer",color:"#374151"}}>Cancel</button>
          <button onClick={attempt} style={{flex:1,padding:"11px 0",borderRadius:12,border:"none",background:"#111827",fontWeight:700,fontSize:14,cursor:"pointer",color:"#fff"}}>Unlock</button>
        </div>
      </div>
    </div>
  );
}

// ── Shared Components ────────────────────────────────────────────────
function Field({ label, value, onChange, type="text", disabled=false, options=[] }) {
  return (
    <div style={{background:disabled?"#FAFAFA":"#fff",border:`1px solid ${disabled?"#F3F4F6":"#E5E7EB"}`,borderRadius:12,padding:"10px 14px"}}>
      <p style={{fontSize:10,color:"#9CA3AF",textTransform:"uppercase",letterSpacing:"0.07em",marginBottom:5,fontWeight:700}}>{label}</p>
      {options.length > 0
        ? <select value={value} onChange={onChange} disabled={disabled}
            style={{width:"100%",background:"transparent",border:"none",outline:"none",fontSize:14,fontWeight:700,color:"#111827",cursor:disabled?"default":"pointer"}}>
            {options.map(o=><option key={o} value={o}>{o}</option>)}
          </select>
        : <input type={type} value={value} onChange={onChange} disabled={disabled}
            style={{width:"100%",background:"transparent",border:"none",outline:"none",fontSize:14,fontWeight:700,color:disabled?"#9CA3AF":"#111827"}}/>
      }
    </div>
  );
}

function Collapsible({ title, children, badge="" }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{marginTop:14}}>
      <button onClick={()=>setOpen(p=>!p)} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",
        background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:12,padding:"11px 16px",
        cursor:"pointer",fontWeight:700,fontSize:13,color:"#111827"}}>
        <span style={{display:"flex",alignItems:"center",gap:8}}>
          {title}
          {badge && <span style={{background:"#111827",color:"#fff",borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:700}}>{badge}</span>}
        </span>
        <span style={{fontSize:16,color:"#9CA3AF"}}>{open?"−":"+"}</span>
      </button>
      {open && <div style={{marginTop:10}}>{children}</div>}
    </div>
  );
}

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || {bg:"#F3F4F6",text:"#374151",dot:"#6B7280",border:"#E5E7EB"};
  return (
    <span style={{display:"inline-flex",alignItems:"center",gap:5,background:c.bg,color:c.text,
      borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700,border:`1px solid ${c.border}`}}>
      <span style={{width:5,height:5,borderRadius:"50%",background:c.dot,display:"inline-block"}}/>
      {status}
    </span>
  );
}

function SyncBadge({ syncing, error }) {
  return (
    <div style={{display:"inline-flex",alignItems:"center",gap:5,padding:"5px 12px",borderRadius:20,fontSize:11,fontWeight:700,
      background:error?"#FEF2F2":syncing?"#FEF3C7":"#D1FAE5",
      color:error?"#991B1B":syncing?"#92400E":"#065F46",
      border:`1px solid ${error?"#FECACA":syncing?"#FDE68A":"#A7F3D0"}`}}>
      <span style={{width:6,height:6,borderRadius:"50%",background:error?"#EF4444":syncing?"#F59E0B":"#10B981",
        animation:syncing?"pulse 1s infinite":"none"}}/>
      {error?"Sync error":syncing?"Syncing…":"Live · shared"}
    </div>
  );
}

function ProgressBar({ pct, color="#10B981", height=6 }) {
  return (
    <div style={{background:"#F3F4F6",borderRadius:999,height,overflow:"hidden"}}>
      <div style={{width:pct+"%",height:"100%",background:color,borderRadius:999,transition:"width 0.5s ease"}}/>
    </div>
  );
}

// ── Production Timeline ──────────────────────────────────────────────
function ProductionTimeline({ item }) {
  const stages = [
    { key:"cutting",   label:"Cutting",   emoji:"✂️" },
    { key:"stitching", label:"Stitching", emoji:"🧵" },
    { key:"packing",   label:"Packing",   emoji:"📦" },
  ];
  return (
    <div style={{display:"flex",alignItems:"flex-start",gap:0,marginTop:4}}>
      {stages.map((st, i) => {
        const s    = item.productionDates[st.key];
        const done = !!s.completed;
        const inProg = !!s.start && !done;
        const days = daysBetween(s.start, s.completed || new Date().toISOString().slice(0,10));
        return (
          <div key={st.key} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",position:"relative"}}>
            {i>0 && <div style={{position:"absolute",left:0,top:16,height:2,width:"50%",background:done||inProg?"#10B981":"#E5E7EB",zIndex:0}}/>}
            {i<2 && <div style={{position:"absolute",right:0,top:16,height:2,width:"50%",background:done?"#10B981":"#E5E7EB",zIndex:0}}/>}
            <div style={{width:32,height:32,borderRadius:"50%",zIndex:1,
              background:done?"#D1FAE5":inProg?"#FEF3C7":"#F3F4F6",
              border:`2px solid ${done?"#10B981":inProg?"#F59E0B":"#E5E7EB"}`,
              display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}}>
              {done?"✓":st.emoji}
            </div>
            <div style={{marginTop:6,textAlign:"center"}}>
              <div style={{fontSize:10,fontWeight:700,color:done?"#065F46":inProg?"#92400E":"#9CA3AF",textTransform:"uppercase"}}>{st.label}</div>
              {s.start && <div style={{fontSize:9,color:"#9CA3AF",marginTop:1}}>{formatDate(s.start)}{s.completed?" → "+formatDate(s.completed):""}</div>}
              {days!==null && s.start && <div style={{fontSize:9,color:"#6B7280",fontWeight:700}}>{days}d</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Style Card ───────────────────────────────────────────────────────
function StyleCard({ item, isAdmin, updateField, updateAccessory, updateAccessoryNote,
  updateProductionDate, lockStage, deleteStyle, submitStyle, submitFabric, submitAccessories,
  updateButtonDetail }) {
  const [collapsed, setCollapsed] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);


  const ordered      = Number(item.orderedQty||0);
  const avg          = Number(item.avgPerGarment||0);
  const garments     = Number(item.garmentQty||0);
  const totalUsage   = avg > 0 && garments > 0 ? avg * garments : Number(item.usedQty||0);
  const leftover     = Math.max(ordered - totalUsage, 0);
  const prog     = stageProgress(item);
  const canEdit       = isAdmin;
  const canEditFabric = isAdmin;
  const canEditAcc    = isAdmin;
  const c = STATUS_COLORS[item.currentStatus] || {bg:"#F3F4F6",dot:"#9CA3AF"};
  const completionColor = prog===100?"#10B981":prog>50?"#3B82F6":"#F59E0B";

  return (
    <div style={{background:"#fff",border:"1px solid #E5E7EB",borderRadius:20,
      boxShadow:"0 1px 6px rgba(0,0,0,0.05)",overflow:"hidden"}}>
      <div style={{height:4,background:c.dot||"#E5E7EB"}}/>
      <div style={{padding:20}}>
        {/* Header row */}
        <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",flexWrap:"wrap",gap:12}}>
          <button onClick={()=>setCollapsed(p=>!p)}
            style={{display:"flex",alignItems:"center",gap:14,background:"none",border:"none",cursor:"pointer",textAlign:"left",padding:0,flex:1}}>
            <div style={{background:"linear-gradient(135deg,#111827,#374151)",color:"#fff",minWidth:60,height:60,borderRadius:16,
              display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"0 8px",textAlign:"center",
              boxShadow:"0 4px 12px rgba(0,0,0,0.25)",flexShrink:0}}>
              <div style={{fontSize:7,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:2}}>STYLE</div>
              <div style={{fontWeight:800,fontSize:11,lineHeight:1.2,wordBreak:"break-all"}}>{item.styleNumber}</div>
            </div>
            <div style={{flex:1}}>
              <div style={{fontWeight:800,fontSize:16,color:"#111827",letterSpacing:"-0.3px"}}>{item.fabric||"New Style"}</div>
              <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4,flexWrap:"wrap"}}>
                <StatusBadge status={item.currentStatus}/>
                {item.submitted && <span style={{fontSize:10,color:"#10B981",fontWeight:700}}>✓ Submitted</span>}
                {isAdmin && !item.submitted && <span style={{fontSize:10,color:"#F59E0B",fontWeight:700,background:"#FEF3C7",padding:"2px 6px",borderRadius:6}}>Unsubmitted</span>}
              </div>
            </div>
          </button>

          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:12,padding:"8px 12px",textAlign:"center"}}>
              <div style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>Leftover</div>
              <div style={{fontWeight:800,fontSize:16,color:"#111827"}}>{leftover.toFixed(1)}<span style={{fontSize:10,fontWeight:600,color:"#9CA3AF"}}>m</span></div>
            </div>
            <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:12,padding:"8px 12px",textAlign:"center"}}>
              <div style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>Production</div>
              <div style={{fontWeight:800,fontSize:16,color:completionColor}}>{prog}<span style={{fontSize:10,fontWeight:600,color:"#9CA3AF"}}>%</span></div>
            </div>
          </div>

          <div style={{display:"flex",gap:8}}>
            {canEdit && !item.submitted && (
              <button onClick={()=>submitStyle(item.id)} style={{background:"#111827",color:"#fff",border:"none",
                padding:"8px 16px",borderRadius:12,fontWeight:700,fontSize:12,cursor:"pointer"}}>Submit</button>
            )}
            {isAdmin && item.submitted && (
              <button onClick={()=>submitStyle(item.id)} style={{background:"#FEF3C7",color:"#92400E",border:"1px solid #FDE68A",
                padding:"8px 12px",borderRadius:12,fontWeight:700,fontSize:12,cursor:"pointer"}}>↩ Unsubmit</button>
            )}
            {isAdmin && !confirmDelete && (
              <button onClick={()=>setConfirmDelete(true)}
                style={{background:"#FEF2F2",color:"#DC2626",border:"1px solid #FECACA",
                  padding:"8px 12px",borderRadius:12,fontSize:12,fontWeight:700,cursor:"pointer"}}>🗑 Delete</button>
            )}
            {isAdmin && confirmDelete && (
              <div style={{display:"flex",alignItems:"center",gap:6,background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:12,padding:"6px 10px"}}>
                <span style={{fontSize:11,fontWeight:700,color:"#DC2626",whiteSpace:"nowrap"}}>Delete style?</span>
                <button onClick={()=>deleteStyle(item.id)}
                  style={{background:"#DC2626",color:"#fff",border:"none",padding:"5px 10px",borderRadius:8,fontSize:11,fontWeight:800,cursor:"pointer"}}>Yes</button>
                <button onClick={()=>setConfirmDelete(false)}
                  style={{background:"#fff",color:"#374151",border:"1px solid #D1D5DB",padding:"5px 10px",borderRadius:8,fontSize:11,fontWeight:700,cursor:"pointer"}}>No</button>
              </div>
            )}
          </div>
        </div>

        {/* Mini timeline */}
        <div style={{marginTop:16}}>
          <ProductionTimeline item={item}/>
        </div>

        {/* Expandable detail */}
        {!collapsed && (
          <div style={{marginTop:20,paddingTop:20,borderTop:"1px solid #F3F4F6"}}>

            {/* Basic fields */}
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <Field label="Style Number" value={item.styleNumber} disabled={!canEdit} onChange={e=>updateField(item.id,"styleNumber",e.target.value)}/>
              <Field label="Fabric Name"  value={item.fabric}      disabled={!canEdit} onChange={e=>updateField(item.id,"fabric",e.target.value)}/>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginTop:10}}>
              <Field label="Ordered (m)" type="number" value={item.orderedQty} disabled={!canEdit} onChange={e=>updateField(item.id,"orderedQty",e.target.value)}/>
              <Field label="Used (m)"    type="number" value={item.usedQty}    disabled={!canEdit} onChange={e=>updateField(item.id,"usedQty",e.target.value)}/>
              <Field label="Avg per Garment (m)" type="number" value={item.avgPerGarment||""} disabled={!canEdit} onChange={e=>updateField(item.id,"avgPerGarment",e.target.value)}/>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginTop:10}}>
              <Field label="No. of Garments" type="number" value={item.garmentQty||""} disabled={!canEdit} onChange={e=>updateField(item.id,"garmentQty",e.target.value)}/>
              <div style={{background:"#FEF3C7",border:"1px solid #FDE68A",borderRadius:12,padding:"10px 14px"}}>
                <div style={{fontSize:10,color:"#92400E",textTransform:"uppercase",fontWeight:700,marginBottom:4}}>Total Usage</div>
                <div style={{fontSize:18,fontWeight:800,color:"#92400E"}}>{(avg>0&&garments>0?(avg*garments):Number(item.usedQty||0)).toFixed(1)} <span style={{fontSize:12,fontWeight:500}}>m</span></div>
              </div>
              <div style={{background:"#D1FAE5",border:"1px solid #A7F3D0",borderRadius:12,padding:"10px 14px"}}>
                <div style={{fontSize:10,color:"#065F46",textTransform:"uppercase",fontWeight:700,marginBottom:4}}>Leftover</div>
                <div style={{fontSize:18,fontWeight:800,color:"#065F46"}}>{leftover.toFixed(1)} <span style={{fontSize:12,fontWeight:500}}>m</span></div>
              </div>
            </div>
            <div style={{marginTop:10}}>
              <Field label="Notes / Remarks" value={item.notes||""} disabled={!canEdit} onChange={e=>updateField(item.id,"notes",e.target.value)}/>
            </div>

            {/* Production Dates */}
            <Collapsible title="Production Dates" badge={prog+"%"}>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {["cutting","stitching","packing"].map(stage=>{
                  const s = item.productionDates[stage];
                  const locked = s.locked && !isAdmin;
                  return (
                    <div key={stage} style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:14,padding:14}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                        <span style={{fontWeight:700,fontSize:13,textTransform:"capitalize",color:"#111827"}}>{stage}</span>
                        <div style={{display:"flex",gap:8,alignItems:"center"}}>
                          {s.locked && !isAdmin && <span style={{fontSize:11,color:"#10B981",fontWeight:700}}>✓ Locked</span>}
                          {(!s.locked || isAdmin) && canEdit && (
                            <button onClick={()=>lockStage(item.id,stage)} style={{background:"#111827",color:"#fff",border:"none",
                              padding:"5px 12px",borderRadius:8,fontSize:11,fontWeight:700,cursor:"pointer"}}>
                              {s.locked?"🔓 Unlock":"Lock"}
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                        <Field label="Started"   type="date" value={s.start}     disabled={locked||!canEdit} onChange={e=>updateProductionDate(item.id,stage,"start",e.target.value)}/>
                        <Field label="Completed" type="date" value={s.completed} disabled={locked||!canEdit} onChange={e=>updateProductionDate(item.id,stage,"completed",e.target.value)}/>
                      </div>
                      {s.start && s.completed && (
                        <div style={{marginTop:8,fontSize:11,color:"#6B7280",fontWeight:600}}>
                          Duration: {daysBetween(s.start,s.completed)} days
                        </div>
                      )}
                    </div>
                  );
                })}
                <Field label="Live Status" value={item.currentStatus} options={STATUS_OPTIONS} disabled={!canEdit}
                  onChange={e=>updateField(item.id,"currentStatus",e.target.value)}/>
              </div>
            </Collapsible>

            {/* Order & Receiving */}
            <Collapsible title="Order & Receiving">
              <div style={{display:"flex",justifyContent:"flex-end",marginBottom:10}}>
                {!item.fabricSubmitted && canEdit
                  ? <button onClick={()=>submitFabric(item.id)} style={{background:"#111827",color:"#fff",border:"none",
                      padding:"7px 16px",borderRadius:10,fontSize:12,fontWeight:700,cursor:"pointer"}}>Submit Fabric</button>
                  : item.fabricSubmitted && <span style={{fontSize:12,color:"#10B981",fontWeight:700}}>✓ Fabric submitted</span>}
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                <Field label="Ordered By"     value={item.orderedBy}    disabled={!canEditFabric} onChange={e=>updateField(item.id,"orderedBy",e.target.value)}/>
                <Field label="Order Date"     type="date" value={item.orderDate}    disabled={!canEditFabric} onChange={e=>updateField(item.id,"orderDate",e.target.value)}/>
                <Field label="Received By"    value={item.receivedBy}   disabled={!canEditFabric} onChange={e=>updateField(item.id,"receivedBy",e.target.value)}/>
                <Field label="Received Date"  type="date" value={item.receivedDate} disabled={!canEditFabric} onChange={e=>updateField(item.id,"receivedDate",e.target.value)}/>
              </div>
            </Collapsible>

            {/* Accessories & Trims */}
            <Collapsible title="Accessories & Trims">
              <div style={{display:"flex",justifyContent:"flex-end",marginBottom:10}}>
                {!item.accessoriesSubmitted && canEdit
                  ? <button onClick={()=>submitAccessories(item.id)} style={{background:"#111827",color:"#fff",border:"none",
                      padding:"7px 16px",borderRadius:10,fontSize:12,fontWeight:700,cursor:"pointer"}}>Submit Accessories</button>
                  : item.accessoriesSubmitted && <span style={{fontSize:12,color:"#10B981",fontWeight:700}}>✓ Accessories submitted</span>}
              </div>
              <div style={{display:"flex",flexDirection:"column",gap:14}}>
                {ACCESSORY_OPTIONS.map(key=>{
                  const val = item.accessories[key]||"";
                  const num = parseQty(val);
                  const unit = INVENTORY_ITEMS.find(i=>i.key===key)?.unit||"pcs";
                  return (
                    <div key={key} style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:14,overflow:"hidden"}}>
                      <div style={{background:"#F3F4F6",borderBottom:"1px solid #E5E7EB",padding:"8px 14px"}}>
                        <span style={{fontSize:11,fontWeight:800,color:"#374151",textTransform:"uppercase",letterSpacing:"0.07em"}}>{ACCESSORY_LABELS[key]}</span>
                      </div>
                      <div style={{padding:12,display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                        {/* Quantity with stepper */}
                        <div style={{background:"#fff",border:"1px solid #E5E7EB",borderRadius:10,padding:"10px 12px"}}>
                          <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:8}}>Quantity</div>
                          <div style={{display:"flex",alignItems:"center",gap:8}}>
                            <button disabled={!canEditAcc} onClick={()=>{ if(num>0) updateAccessory(item.id,key,`${num-1} ${unit}`); }}
                              style={{width:30,height:30,borderRadius:8,border:"1px solid #D1D5DB",
                                background:canEditAcc?"#F9FAFB":"#F3F4F6",fontWeight:800,fontSize:16,
                                cursor:canEditAcc?"pointer":"default",display:"flex",alignItems:"center",
                                justifyContent:"center",color:"#374151",flexShrink:0,opacity:canEditAcc?1:0.5}}>−</button>
                            <div style={{flex:1,textAlign:"center"}}>
                              <div style={{fontWeight:800,fontSize:18,color:num>0?"#111827":"#D1D5DB"}}>{num>0?num.toLocaleString():"—"}</div>
                              <div style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>{unit}</div>
                            </div>
                            <button disabled={!canEditAcc} onClick={()=>{ updateAccessory(item.id,key,`${num+1} ${unit}`); }}
                              style={{width:30,height:30,borderRadius:8,border:"1px solid #D1D5DB",
                                background:canEditAcc?"#111827":"#F3F4F6",fontWeight:800,fontSize:16,
                                cursor:canEditAcc?"pointer":"default",display:"flex",alignItems:"center",
                                justifyContent:"center",color:canEditAcc?"#fff":"#9CA3AF",flexShrink:0,opacity:canEditAcc?1:0.5}}>+</button>
                          </div>
                          {canEditAcc && (
                            <input type="number" min="0" value={num||""} placeholder="or type qty"
                              onChange={e=>updateAccessory(item.id,key,e.target.value?`${e.target.value} ${unit}`:"")}
                              style={{width:"100%",marginTop:8,padding:"6px 8px",border:"1px solid #E5E7EB",
                                borderRadius:8,fontSize:12,fontWeight:600,color:"#374151",outline:"none",
                                background:"#F9FAFB",textAlign:"center"}}/>
                          )}
                        </div>
                        {/* Customisation */}
                        <Field label="Customisation" value={(item.accessoryNotes||{})[key]||""}
                          disabled={!canEditAcc} onChange={e=>updateAccessoryNote(item.id,key,e.target.value)}/>
                      </div>
                    </div>
                  );
                })}
                {/* ── Buttons Detail Section ── */}
                {parseQty(item.accessories.buttons||"") > 0 && (
                  <div style={{border:"2px solid #E0E7FF",borderRadius:14,overflow:"hidden",marginTop:4}}>
                    <div style={{background:"linear-gradient(90deg,#EEF2FF,#E0E7FF)",borderBottom:"1px solid #C7D2FE",padding:"8px 14px",display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontSize:18}}>🔘</span>
                      <span style={{fontSize:11,fontWeight:800,color:"#3730A3",textTransform:"uppercase",letterSpacing:"0.07em"}}>Button Specifications</span>
                    </div>
                    <div style={{padding:14,display:"flex",flexDirection:"column",gap:10}}>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                        {/* Size */}
                        <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:10,padding:"10px 12px"}}>
                          <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:8}}>Size</div>
                          {canEditAcc ? (
                            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                              {BUTTON_SIZES.map(s=>(
                                <button key={s} onClick={()=>updateButtonDetail(item.id,"size",s)}
                                  style={{padding:"4px 10px",borderRadius:8,border:`1.5px solid ${(item.buttonDetails||{}).size===s?"#4F46E5":"#E5E7EB"}`,
                                    background:(item.buttonDetails||{}).size===s?"#4F46E5":"#fff",
                                    color:(item.buttonDetails||{}).size===s?"#fff":"#374151",
                                    fontWeight:700,fontSize:11,cursor:"pointer"}}>
                                  {s}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div style={{fontWeight:800,fontSize:14,color:(item.buttonDetails||{}).size?"#111827":"#D1D5DB"}}>{(item.buttonDetails||{}).size||"—"}</div>
                          )}
                        </div>
                        {/* Type */}
                        <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:10,padding:"10px 12px"}}>
                          <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:8}}>Type</div>
                          {canEditAcc ? (
                            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                              {BUTTON_TYPES.map(t=>(
                                <button key={t} onClick={()=>updateButtonDetail(item.id,"type",t)}
                                  style={{padding:"4px 10px",borderRadius:8,border:`1.5px solid ${(item.buttonDetails||{}).type===t?"#4F46E5":"#E5E7EB"}`,
                                    background:(item.buttonDetails||{}).type===t?"#4F46E5":"#fff",
                                    color:(item.buttonDetails||{}).type===t?"#fff":"#374151",
                                    fontWeight:700,fontSize:11,cursor:"pointer"}}>
                                  {t}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div style={{fontWeight:800,fontSize:14,color:(item.buttonDetails||{}).type?"#111827":"#D1D5DB"}}>{(item.buttonDetails||{}).type||"—"}</div>
                          )}
                        </div>
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                        {/* Material */}
                        <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:10,padding:"10px 12px"}}>
                          <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:8}}>Material</div>
                          {canEditAcc ? (
                            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
                              {BUTTON_MATERIALS.map(m=>(
                                <button key={m} onClick={()=>updateButtonDetail(item.id,"material",m)}
                                  style={{padding:"4px 10px",borderRadius:8,border:`1.5px solid ${(item.buttonDetails||{}).material===m?"#4F46E5":"#E5E7EB"}`,
                                    background:(item.buttonDetails||{}).material===m?"#4F46E5":"#fff",
                                    color:(item.buttonDetails||{}).material===m?"#fff":"#374151",
                                    fontWeight:700,fontSize:11,cursor:"pointer"}}>
                                  {m}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div style={{fontWeight:800,fontSize:14,color:(item.buttonDetails||{}).material?"#111827":"#D1D5DB"}}>{(item.buttonDetails||{}).material||"—"}</div>
                          )}
                        </div>
                        {/* Color & Finish */}
                        <div style={{background:"#F9FAFB",border:"1px solid #E5E7EB",borderRadius:10,padding:"10px 12px"}}>
                          <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:8}}>Color & Finish</div>
                          <div style={{display:"flex",flexDirection:"column",gap:6}}>
                            <input disabled={!canEditAcc} value={(item.buttonDetails||{}).color||""} placeholder="e.g. White, Navy…"
                              onChange={e=>updateButtonDetail(item.id,"color",e.target.value)}
                              style={{width:"100%",padding:"5px 8px",border:"1px solid #E5E7EB",borderRadius:7,fontSize:12,fontWeight:600,color:"#374151",outline:"none",background:canEditAcc?"#fff":"#F3F4F6"}}/>
                            <input disabled={!canEditAcc} value={(item.buttonDetails||{}).finish||""} placeholder="e.g. Matte, Glossy…"
                              onChange={e=>updateButtonDetail(item.id,"finish",e.target.value)}
                              style={{width:"100%",padding:"5px 8px",border:"1px solid #E5E7EB",borderRadius:7,fontSize:12,fontWeight:600,color:"#374151",outline:"none",background:canEditAcc?"#fff":"#F3F4F6"}}/>
                          </div>
                        </div>
                      </div>
                      {/* Button summary chips */}
                      {((item.buttonDetails||{}).size||(item.buttonDetails||{}).type||(item.buttonDetails||{}).material) && (
                        <div style={{display:"flex",flexWrap:"wrap",gap:6,paddingTop:6,borderTop:"1px solid #E5E7EB"}}>
                          {["size","type","material","color","finish"].map(f=>(item.buttonDetails||{})[f]?(
                            <span key={f} style={{background:"#EEF2FF",color:"#3730A3",borderRadius:20,padding:"3px 10px",fontSize:10,fontWeight:700,border:"1px solid #C7D2FE"}}>
                              {(item.buttonDetails||{})[f]}
                            </span>
                          ):null)}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </Collapsible>

          </div>
        )}
      </div>
    </div>
  );
}

// ── Inventory Tab ────────────────────────────────────────────────────
function InventoryTab({ orders }) {
  const inventory = useMemo(() => deriveInventory(orders), [orders]);
  const submittedCount = orders.filter(o=>o.submitted).length;

  return (
    <div>
      <div style={{background:"linear-gradient(135deg,#0F172A,#1E293B)",borderRadius:16,padding:"16px 20px",marginBottom:16,
        display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
        <div>
          <div style={{fontSize:11,color:"#64748B",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:4}}>Auto-Derived Inventory</div>
          <div style={{fontSize:13,color:"#94A3B8",fontWeight:500}}>Totals are calculated automatically from submitted styles</div>
        </div>
        <div style={{background:"rgba(16,185,129,0.15)",border:"1px solid rgba(16,185,129,0.3)",borderRadius:12,padding:"8px 14px",textAlign:"center"}}>
          <div style={{fontSize:10,color:"#6EE7B7",fontWeight:700,textTransform:"uppercase"}}>Submitted Styles</div>
          <div style={{fontSize:22,fontWeight:800,color:"#fff"}}>{submittedCount}</div>
        </div>
      </div>

      {submittedCount === 0 && (
        <div style={{background:"#FEF3C7",border:"1px solid #FDE68A",borderRadius:14,padding:"16px 20px",marginBottom:16,fontSize:13,color:"#92400E",fontWeight:600,textAlign:"center"}}>
          ⚠️ No submitted styles yet — submit a style to see inventory totals appear here
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12}}>
        {INVENTORY_ITEMS.map(invItem=>{
          const qty = inventory[invItem.key] || 0;
          const hasLimit = invItem.reorder !== null;
          const low = hasLimit && qty < invItem.reorder;
          const pct = hasLimit
            ? Math.min(Math.round((qty / (invItem.reorder * 2)) * 100), 100)
            : Math.min(Math.round((qty / 2000) * 100), 100);
          const barColor = !hasLimit ? "#3B82F6" : low ? "#EF4444" : pct > 70 ? "#10B981" : "#F59E0B";

          // Which submitted styles contribute to this item
          const contributors = orders.filter(o => {
            if (!o.submitted) return false;
            if (invItem.key === "fabricTotal") return Number(o.orderedQty||0) > 0;
            return parseQty(o.accessories[invItem.key]) > 0;
          });

          return (
            <div key={invItem.key} style={{background:"#fff",
              border:`1px solid ${low&&qty>0?"#FECACA":"#E5E7EB"}`,
              borderRadius:18,padding:18,
              boxShadow:low&&qty>0?"0 0 0 2px #FEE2E2":"none"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                <div style={{fontSize:11,color:"#6B7280",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.06em",lineHeight:1.4}}>{invItem.label}</div>
                <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4}}>
                  {hasLimit && low && qty > 0 && (
                    <span style={{background:"#FEF2F2",color:"#EF4444",fontSize:9,fontWeight:800,padding:"2px 7px",borderRadius:20,border:"1px solid #FECACA",whiteSpace:"nowrap"}}>LOW</span>
                  )}
                  {!hasLimit && (
                    <span style={{background:"#EFF6FF",color:"#1D4ED8",fontSize:9,fontWeight:800,padding:"2px 7px",borderRadius:20,border:"1px solid #BFDBFE",whiteSpace:"nowrap"}}>No limit</span>
                  )}
                </div>
              </div>

              <div style={{display:"flex",alignItems:"baseline",gap:4,marginBottom:10}}>
                <div style={{fontSize:28,fontWeight:800,color:qty>0?"#111827":"#D1D5DB"}}>{qty.toLocaleString()}</div>
                <span style={{fontSize:12,color:"#9CA3AF",fontWeight:600}}>{invItem.unit}</span>
              </div>

              <ProgressBar pct={pct} color={barColor}/>

              {hasLimit && (
                <div style={{fontSize:10,color:"#9CA3AF",marginTop:5,fontWeight:600}}>
                  Reorder point: {invItem.reorder.toLocaleString()} {invItem.unit}
                </div>
              )}

              {contributors.length > 0 && (
                <div style={{marginTop:10,paddingTop:10,borderTop:"1px solid #F3F4F6"}}>
                  <div style={{fontSize:9,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:5}}>From styles</div>
                  <div style={{display:"flex",flexDirection:"column",gap:3}}>
                    {contributors.map(o=>{
                      const contrib = invItem.key==="fabricTotal" ? Number(o.orderedQty||0) : parseQty(o.accessories[invItem.key]);
                      return (
                        <div key={o.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                          <span style={{fontSize:10,color:"#6B7280",fontWeight:700}}>{o.styleNumber}</span>
                          <span style={{fontSize:10,color:"#374151",fontWeight:800}}>{contrib.toLocaleString()} {invItem.unit}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main App ─────────────────────────────────────────────────────────
export default function InventoryTracker() {
  const [orders,    setOrders]    = useState([]);
  const [pos,       setPos]       = useState([]);
  const [counter,   setCounter]   = useState(1002);
  const [poCounter, setPoCounter] = useState(2);
  const [search,    setSearch]    = useState("");
  const [syncing,   setSyncing]   = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [loaded,    setLoaded]    = useState(false);
  const [activeTab, setActiveTab] = useState("styles");
  const [role,      setRole]      = useState(null);
  const [showAdminUpgrade, setShowAdminUpgrade] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy,    setSortBy]    = useState("newest");
  const [expandedPos, setExpandedPos] = useState({});
  const [addingStyleToPo, setAddingStyleToPo] = useState(null); // poId
  const [confirmDeletePo, setConfirmDeletePo] = useState(null); // poId pending delete

  const isAdmin = role === "admin";

  // Load persisted data
  useEffect(() => {
    (async () => {
      const remote = await loadShared();
      if (remote?.orders) {
        setOrders(remote.orders);
        setPos(remote.pos || DEFAULT_POS);
        setCounter(remote.counter||1002);
        setPoCounter(remote.poCounter||2);
      }
      else { setOrders(DEFAULT_ORDERS); setPos(DEFAULT_POS); }
      setLoaded(true);
    })();
  }, []);

  // Persist orders on change
  useEffect(() => {
    if (!loaded) return;
    setSyncing(true); setSyncError(false);
    const t = setTimeout(async () => {
      try {
        await saveShared(orders, pos, counter);
        setSyncError(false);
      } catch { setSyncError(true); }
      finally { setSyncing(false); }
    }, 1000);
    return () => clearTimeout(t);
  }, [orders, pos, counter, loaded]);

  // Mutations
  const addPO = () => {
    const n = createPO(`PO-2026-${String(poCounter).padStart(3,"0")}`);
    setPos(p => [n, ...p]);
    setPoCounter(p => p+1);
    setExpandedPos(prev => ({...prev, [n.id]: true}));
  };

  const deletePO = useCallback(id => {
    setPos(p => p.filter(po => po.id!==id));
    setOrders(p => p.filter(o => o.poId!==id));
  }, []);

  const updatePOField = useCallback((id, field, value) =>
    setPos(p => p.map(po => po.id===id ? {...po,[field]:value} : po)), []);

  const addStyle = (poId="") => {
    const n = createStyle(`IV-${counter}`, poId);
    setOrders(p => [n, ...p]);
    setCounter(p => p + 1);
    if (poId) setExpandedPos(prev => ({...prev, [poId]: true}));
  };

  const updateField = useCallback((id, field, value) =>
    setOrders(p => p.map(o => o.id===id ? {...o,[field]:value} : o)), []);

  const updateAccessory = useCallback((id, field, value) =>
    setOrders(p => p.map(o => o.id===id ? {...o,accessories:{...o.accessories,[field]:value}} : o)), []);

  const updateAccessoryNote = useCallback((id, field, value) =>
    setOrders(p => p.map(o => o.id===id ? {...o,accessoryNotes:{...(o.accessoryNotes||{}),[field]:value}} : o)), []);

  const updateButtonDetail = useCallback((id, field, value) =>
    setOrders(p => p.map(o => o.id===id ? {...o,buttonDetails:{...(o.buttonDetails||{}),[field]:value}} : o)), []);

  const updateProductionDate = useCallback((id, stage, field, value) =>
    setOrders(p => p.map(o => o.id===id
      ? {...o,productionDates:{...o.productionDates,[stage]:{...o.productionDates[stage],[field]:value}}}
      : o)), []);

  const lockStage = useCallback((id, stage) =>
    setOrders(p => p.map(o => {
      if (o.id!==id) return o;
      const cur = o.productionDates[stage];
      return {...o,productionDates:{...o.productionDates,[stage]:{...cur,locked:!cur.locked}}};
    })), []);

  const deleteStyle = useCallback(id => setOrders(p => p.filter(o => o.id!==id)), []);

  const submitStyle = useCallback(id => {
    setOrders(p => {
      const updated = p.map(o => o.id===id ? {...o,submitted:!o.submitted} : o);
      return [...updated.filter(o=>!o.submitted), ...updated.filter(o=>o.submitted)];
    });
  }, []);

  const submitFabric = useCallback(id =>
    setOrders(p => p.map(o => o.id===id ? {...o,fabricSubmitted:true} : o)), []);

  const submitAccessories = useCallback(id =>
    setOrders(p => p.map(o => o.id===id ? {...o,accessoriesSubmitted:true} : o)), []);

  // Derived values
  const filtered = useMemo(() => {
    let list = orders.filter(o =>
      (o.styleNumber.toLowerCase().includes(search.toLowerCase()) ||
       o.fabric.toLowerCase().includes(search.toLowerCase())) &&
      (statusFilter==="All" || o.currentStatus===statusFilter)
    );
    if (sortBy==="newest")   list = [...list].sort((a,b) => new Date(b.createdAt||0)-new Date(a.createdAt||0));
    if (sortBy==="status")   list = [...list].sort((a,b) => (STATUS_ORDER[a.currentStatus]||0)-(STATUS_ORDER[b.currentStatus]||0));
    if (sortBy==="leftover") list = [...list].sort((a,b) => Math.max(b.orderedQty-b.usedQty,0)-Math.max(a.orderedQty-a.usedQty,0));
    return list;
  }, [orders, search, statusFilter, sortBy]);

  const totals = useMemo(() => orders.reduce((a, o) => {
    const ord=Number(o.orderedQty||0), used=Number(o.usedQty||0);
    return { ordered:a.ordered+ord, used:a.used+used, leftover:a.leftover+Math.max(ord-used,0) };
  }, {ordered:0,used:0,leftover:0}), [orders]);

  const statusGroups = useMemo(() =>
    STATUS_OPTIONS.reduce((a,s) => ({...a,[s]:orders.filter(o=>o.currentStatus===s).length}),{}),
  [orders]);

  const readyToShipTotal = useMemo(() =>
    orders.filter(o=>o.currentStatus==="Ready To Ship").reduce((a,o) => a+Number(o.orderedQty||0),0),
  [orders]);

  // Gate: show login until authenticated
  if (!role) return <LoginGate onLogin={r=>setRole(r)}/>;

  if (!loaded) return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100vh",flexDirection:"column",gap:12,background:"#F3F4F6"}}>
      <div style={{width:32,height:32,border:"3px solid #E5E7EB",borderTopColor:"#111827",borderRadius:"50%",animation:"spin 0.7s linear infinite"}}/>
      <span style={{fontSize:13,color:"#9CA3AF",fontWeight:600}}>Loading shared data…</span>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}`}</style>
    </div>
  );

  const TABS = [
    { key:"styles",      label:"Styles",      badge:orders.length },
    { key:"fabric",      label:"Fabric",      badge:null },
    { key:"accessories", label:"Accessories", badge:null },
    { key:"inventory",   label:"Inventory",   badge:null },
  ];

  return (
    <div style={{minHeight:"100vh",background:"#F3F4F6",fontFamily:"'DM Sans',-apple-system,sans-serif"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
        input:disabled,select:disabled{opacity:0.55;}
        button:active{transform:scale(0.97);}
        ::-webkit-scrollbar{width:4px;}
        ::-webkit-scrollbar-thumb{background:#D1D5DB;border-radius:4px;}
        input[type=number]::-webkit-inner-spin-button{opacity:0.4;}
      `}</style>

      {showAdminUpgrade && (
        <AdminUpgradeModal onClose={()=>setShowAdminUpgrade(false)} onLogin={()=>setRole("admin")}/>
      )}

      <div style={{maxWidth:920,margin:"0 auto",padding:"20px 14px 80px"}}>

        {/* Hero Banner */}
        <div style={{background:"linear-gradient(135deg,#0F172A 0%,#1E293B 50%,#0F172A 100%)",
          borderRadius:28,padding:"24px 28px",color:"#fff",marginBottom:16,position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:-60,right:-60,width:220,height:220,borderRadius:"50%",background:"rgba(255,255,255,0.04)"}}/>
          <div style={{position:"absolute",bottom:-80,left:20,width:200,height:200,borderRadius:"50%",background:"rgba(255,255,255,0.03)"}}/>
          <div style={{position:"relative",zIndex:1}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:10,marginBottom:20}}>
              <div>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:10}}>
                  <p style={{fontSize:10,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.12em",fontWeight:700}}>
                    INDE EN VOGUE · INVENTORY TRACKER
                  </p>
                  <SyncBadge syncing={syncing} error={syncError}/>
                </div>
                <div style={{fontSize:44,fontWeight:800,lineHeight:1,letterSpacing:"-1px"}}>
                  {totals.leftover.toLocaleString()}
                  <span style={{fontSize:18,fontWeight:500,color:"#94A3B8",marginLeft:8}}>metres leftover</span>
                </div>
                <div style={{color:"#64748B",fontSize:12,marginTop:6}}>Across {orders.length} active style{orders.length!==1?"s":""}</div>
              </div>

              <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:8}}>
                <div style={{display:"inline-flex",alignItems:"center",gap:6,padding:"5px 12px",borderRadius:20,
                  background:isAdmin?"rgba(251,191,36,0.15)":"rgba(255,255,255,0.08)",
                  border:`1px solid ${isAdmin?"rgba(251,191,36,0.3)":"rgba(255,255,255,0.1)"}`}}>
                  <span style={{fontSize:13}}>{isAdmin?"🔐":"👷"}</span>
                  <span style={{fontSize:11,fontWeight:800,color:isAdmin?"#FCD34D":"#94A3B8",textTransform:"uppercase",letterSpacing:"0.06em"}}>
                    {isAdmin?"Admin":"Employee"}
                  </span>
                </div>
                <div style={{display:"flex",gap:6}}>
                  {!isAdmin && (
                    <button onClick={()=>setShowAdminUpgrade(true)} style={{fontSize:10,fontWeight:700,
                      color:"#64748B",background:"rgba(255,255,255,0.05)",border:"1px solid rgba(255,255,255,0.08)",
                      borderRadius:20,padding:"4px 10px",cursor:"pointer"}}>
                      Switch to Admin
                    </button>
                  )}
                  {isAdmin && (
                    <button onClick={()=>setRole("employee")} style={{fontSize:10,fontWeight:700,
                      color:"#64748B",background:"rgba(255,255,255,0.05)",border:"1px solid rgba(255,255,255,0.08)",
                      borderRadius:20,padding:"4px 10px",cursor:"pointer"}}>
                      Drop to Employee
                    </button>
                  )}
                  <button onClick={()=>setRole(null)} style={{fontSize:10,fontWeight:700,
                    color:"#EF4444",background:"rgba(239,68,68,0.1)",border:"1px solid rgba(239,68,68,0.2)",
                    borderRadius:20,padding:"4px 10px",cursor:"pointer"}}>
                    Log out
                  </button>
                </div>
              </div>
            </div>

            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {[
                ["📦 Ordered",         totals.ordered.toLocaleString()+"m"],
                ["✂️ Used",            totals.used.toLocaleString()+"m"],
                ["🚀 Ready to Ship",   readyToShipTotal+"m"],
                ["🧺 Styles",          orders.length],
              ].map(([l,v])=>(
                <div key={l} style={{background:"rgba(255,255,255,0.07)",borderRadius:12,padding:"9px 14px",border:"1px solid rgba(255,255,255,0.08)"}}>
                  <div style={{fontSize:10,color:"#94A3B8",marginBottom:2,fontWeight:600}}>{l}</div>
                  <div style={{fontWeight:800,fontSize:15}}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Pipeline / Status Filters */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,marginBottom:16}}>
          {STATUS_OPTIONS.map(s=>{
            const c     = STATUS_COLORS[s] || {};
            const count = statusGroups[s]  || 0;
            const active = statusFilter === s;
            return (
              <button key={s} onClick={()=>setStatusFilter(active?"All":s)}
                style={{background:active?c.bg||"#F3F4F6":"#fff",borderRadius:14,padding:"12px 12px",
                  border:`1.5px solid ${active?c.border||"#E5E7EB":"#E5E7EB"}`,
                  cursor:"pointer",textAlign:"left",transition:"all 0.15s"}}>
                <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:5}}>
                  <span style={{width:7,height:7,borderRadius:"50%",background:c.dot||"#9CA3AF",flexShrink:0}}/>
                  <span style={{fontSize:9,color:active?c.text:"#9CA3AF",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.05em",lineHeight:1.3}}>{s}</span>
                </div>
                <div style={{fontSize:24,fontWeight:800,color:active?c.text:"#111827"}}>{count}</div>
              </button>
            );
          })}
        </div>

        {/* Tabs */}
        <div style={{display:"flex",gap:6,marginBottom:16,background:"#fff",borderRadius:16,padding:5,border:"1px solid #E5E7EB"}}>
          {TABS.map(({key,label,badge})=>(
            <button key={key} onClick={()=>setActiveTab(key)} style={{flex:1,padding:"9px 0",borderRadius:11,border:"none",cursor:"pointer",
              fontWeight:700,fontSize:12,position:"relative",
              background:activeTab===key?"#111827":"transparent",
              color:activeTab===key?"#fff":"#6B7280"}}>
              {label}
              {badge!==null && badge!==undefined && badge>0 && (
                <span style={{position:"absolute",top:4,right:8,
                  background:activeTab===key?"#fff":"#EF4444",
                  color:activeTab===key?"#111827":"#fff",
                  fontSize:9,fontWeight:800,borderRadius:20,padding:"0px 5px",lineHeight:"16px"}}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── STYLES TAB ── */}
        {activeTab==="styles" && (<>
          {/* Action bar */}
          <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap",alignItems:"center"}}>
            {isAdmin && <button onClick={addPO} style={{background:"linear-gradient(135deg,#1D4ED8,#2563EB)",color:"#fff",border:"none",
              padding:"10px 20px",borderRadius:12,fontWeight:700,fontSize:13,cursor:"pointer",display:"flex",alignItems:"center",gap:6,boxShadow:"0 2px 8px rgba(37,99,235,0.35)"}}>
              📋 + Add PO
            </button>}
            {isAdmin && <button onClick={()=>addStyle("")} style={{background:"#111827",color:"#fff",border:"none",
              padding:"10px 20px",borderRadius:12,fontWeight:700,fontSize:13,cursor:"pointer"}}>
              + Add Style (No PO)
            </button>}
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Search style number or fabric…"
              style={{flex:1,minWidth:200,padding:"10px 16px",border:"1px solid #E5E7EB",borderRadius:12,
                fontSize:13,background:"#fff",outline:"none"}}/>
            <select value={sortBy} onChange={e=>setSortBy(e.target.value)}
              style={{padding:"10px 14px",border:"1px solid #E5E7EB",borderRadius:12,fontSize:13,
                background:"#fff",outline:"none",fontWeight:600,cursor:"pointer",color:"#374151"}}>
              <option value="newest">Newest</option>
              <option value="status">By Status</option>
              <option value="leftover">Most Leftover</option>
            </select>
          </div>

          {statusFilter!=="All" && (
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <span style={{fontSize:12,color:"#6B7280",fontWeight:600}}>Filtered by:</span>
              <StatusBadge status={statusFilter}/>
              <button onClick={()=>setStatusFilter("All")} style={{fontSize:11,color:"#EF4444",fontWeight:700,background:"none",border:"none",cursor:"pointer"}}>✕ Clear</button>
            </div>
          )}

          {/* PO Groups */}
          <div style={{display:"flex",flexDirection:"column",gap:16}}>
            {pos.map(po => {
              const poStyles = filtered.filter(o => o.poId === po.id);
              const isExpanded = expandedPos[po.id] !== false;
              const poSubmitted = poStyles.filter(o=>o.submitted).length;
              const poTotal = poStyles.length;
              const poStatus = poTotal===0?"No Styles":poSubmitted===poTotal&&poTotal>0?"All Submitted":`${poSubmitted}/${poTotal} Submitted`;
              return (
                <div key={po.id} style={{border:"2px solid #DBEAFE",borderRadius:20,overflow:"hidden",background:"#fff"}}>
                  {/* PO Header */}
                  <div style={{background:"linear-gradient(135deg,#EFF6FF,#DBEAFE)",padding:"14px 18px"}}>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
                      <button onClick={()=>setExpandedPos(prev=>({...prev,[po.id]:!isExpanded}))}
                        style={{display:"flex",alignItems:"center",gap:12,background:"none",border:"none",cursor:"pointer",textAlign:"left",padding:0,flex:1}}>
                        <div style={{width:44,height:44,background:"linear-gradient(135deg,#1D4ED8,#3B82F6)",borderRadius:12,
                          display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,boxShadow:"0 4px 10px rgba(37,99,235,0.3)",flexShrink:0}}>
                          📋
                        </div>
                        <div>
                          <div style={{fontWeight:800,fontSize:17,color:"#1E3A8A",letterSpacing:"-0.3px"}}>{po.poNumber}</div>
                          <div style={{display:"flex",gap:10,marginTop:3,flexWrap:"wrap",alignItems:"center"}}>
                            {po.buyer && <span style={{fontSize:11,color:"#3B82F6",fontWeight:700}}>👤 {po.buyer}</span>}
                            {po.deliveryDate && <span style={{fontSize:11,color:"#6B7280",fontWeight:600}}>📅 {formatDate(po.deliveryDate)}</span>}
                            <span style={{fontSize:10,fontWeight:700,color:poSubmitted===poTotal&&poTotal>0?"#065F46":"#92400E",
                              background:poSubmitted===poTotal&&poTotal>0?"#D1FAE5":"#FEF3C7",
                              padding:"2px 8px",borderRadius:20}}>{poStatus}</span>
                          </div>
                        </div>
                        <span style={{marginLeft:8,fontSize:18,color:"#3B82F6",fontWeight:800}}>{isExpanded?"▾":"▸"}</span>
                      </button>
                      <div style={{display:"flex",gap:8,alignItems:"center"}}>
                        <div style={{background:"rgba(59,130,246,0.12)",borderRadius:12,padding:"6px 14px",textAlign:"center",border:"1px solid #BFDBFE"}}>
                          <div style={{fontSize:9,color:"#3B82F6",fontWeight:700,textTransform:"uppercase"}}>Styles</div>
                          <div style={{fontWeight:800,fontSize:18,color:"#1E3A8A"}}>{poTotal}</div>
                        </div>
                        {isAdmin && <button onClick={()=>addStyle(po.id)} style={{background:"#1D4ED8",color:"#fff",border:"none",
                          padding:"8px 14px",borderRadius:10,fontWeight:700,fontSize:12,cursor:"pointer"}}>+ Style</button>}
                        {isAdmin && confirmDeletePo !== po.id && (
                          <button onClick={()=>setConfirmDeletePo(po.id)}
                            style={{background:"#FEF2F2",color:"#DC2626",border:"1px solid #FECACA",
                              padding:"8px 10px",borderRadius:10,fontSize:12,fontWeight:700,cursor:"pointer"}}>🗑 Delete PO</button>
                        )}
                        {isAdmin && confirmDeletePo === po.id && (
                          <div style={{display:"flex",alignItems:"center",gap:6,background:"#FEF2F2",border:"1px solid #FECACA",borderRadius:10,padding:"6px 10px"}}>
                            <span style={{fontSize:11,fontWeight:700,color:"#DC2626",whiteSpace:"nowrap"}}>Delete PO + all styles?</span>
                            <button onClick={()=>{deletePO(po.id);setConfirmDeletePo(null);}}
                              style={{background:"#DC2626",color:"#fff",border:"none",padding:"5px 10px",borderRadius:8,fontSize:11,fontWeight:800,cursor:"pointer"}}>Yes</button>
                            <button onClick={()=>setConfirmDeletePo(null)}
                              style={{background:"#fff",color:"#374151",border:"1px solid #D1D5DB",padding:"5px 10px",borderRadius:8,fontSize:11,fontWeight:700,cursor:"pointer"}}>No</button>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* PO editable fields when expanded */}
                    {isExpanded && isAdmin && (
                      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginTop:12}}>
                        <div style={{background:"rgba(255,255,255,0.7)",borderRadius:10,padding:"8px 12px",border:"1px solid #BFDBFE"}}>
                          <div style={{fontSize:9,color:"#3B82F6",fontWeight:700,textTransform:"uppercase",marginBottom:4}}>PO Number</div>
                          <input value={po.poNumber} onChange={e=>updatePOField(po.id,"poNumber",e.target.value)}
                            style={{width:"100%",background:"transparent",border:"none",outline:"none",fontSize:13,fontWeight:700,color:"#1E3A8A"}}/>
                        </div>
                        <div style={{background:"rgba(255,255,255,0.7)",borderRadius:10,padding:"8px 12px",border:"1px solid #BFDBFE"}}>
                          <div style={{fontSize:9,color:"#3B82F6",fontWeight:700,textTransform:"uppercase",marginBottom:4}}>Buyer</div>
                          <input value={po.buyer||""} onChange={e=>updatePOField(po.id,"buyer",e.target.value)} placeholder="Buyer name…"
                            style={{width:"100%",background:"transparent",border:"none",outline:"none",fontSize:13,fontWeight:700,color:"#1E3A8A"}}/>
                        </div>
                        <div style={{background:"rgba(255,255,255,0.7)",borderRadius:10,padding:"8px 12px",border:"1px solid #BFDBFE"}}>
                          <div style={{fontSize:9,color:"#3B82F6",fontWeight:700,textTransform:"uppercase",marginBottom:4}}>Delivery Date</div>
                          <input type="date" value={po.deliveryDate||""} onChange={e=>updatePOField(po.id,"deliveryDate",e.target.value)}
                            style={{width:"100%",background:"transparent",border:"none",outline:"none",fontSize:13,fontWeight:700,color:"#1E3A8A"}}/>
                        </div>
                      </div>
                    )}
                  </div>
                  {/* PO Styles */}
                  {isExpanded && (
                    <div style={{padding:"12px 14px",display:"flex",flexDirection:"column",gap:10}}>
                      {poStyles.length===0 ? (
                        <div style={{textAlign:"center",padding:"24px 0",color:"#93C5FD",fontSize:13,fontWeight:600}}>
                          No styles in this PO yet — click "+ Style" to add one
                        </div>
                      ) : poStyles.map(item=>(
                        <StyleCard key={item.id} item={item} isAdmin={isAdmin}
                          updateField={updateField} updateAccessory={updateAccessory}
                          updateAccessoryNote={updateAccessoryNote}
                          updateProductionDate={updateProductionDate} lockStage={lockStage}
                          deleteStyle={deleteStyle} submitStyle={submitStyle}
                          submitFabric={submitFabric} submitAccessories={submitAccessories}
                          updateButtonDetail={updateButtonDetail}/>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Styles without a PO */}
            {(() => {
              const noPOStyles = filtered.filter(o => !o.poId || !pos.find(p=>p.id===o.poId));
              if (noPOStyles.length === 0 && pos.length > 0) return null;
              return (
                <div style={{border:"1px dashed #D1D5DB",borderRadius:20,overflow:"hidden",background:"#FAFAFA"}}>
                  <div style={{background:"#F3F4F6",padding:"12px 18px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{width:36,height:36,background:"#E5E7EB",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16}}>📄</div>
                      <div>
                        <div style={{fontWeight:700,fontSize:14,color:"#374151"}}>No PO Assigned</div>
                        <div style={{fontSize:11,color:"#9CA3AF",fontWeight:600}}>{noPOStyles.length} style{noPOStyles.length!==1?"s":""}</div>
                      </div>
                    </div>
                  </div>
                  {noPOStyles.length > 0 && (
                    <div style={{padding:"12px 14px",display:"flex",flexDirection:"column",gap:10}}>
                      {noPOStyles.map(item=>(
                        <StyleCard key={item.id} item={item} isAdmin={isAdmin}
                          updateField={updateField} updateAccessory={updateAccessory}
                          updateAccessoryNote={updateAccessoryNote}
                          updateProductionDate={updateProductionDate} lockStage={lockStage}
                          deleteStyle={deleteStyle} submitStyle={submitStyle}
                          submitFabric={submitFabric} submitAccessories={submitAccessories}
                          updateButtonDetail={updateButtonDetail}/>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {filtered.length===0 && pos.length===0 && (
              <div style={{textAlign:"center",padding:"40px 0",color:"#9CA3AF",fontSize:14}}>
                No styles found. {isAdmin||role==="employee"?"Add a PO above.":""}
              </div>
            )}
          </div>
        </>)}

        {/* ── FABRIC TAB ── */}
        {activeTab==="fabric" && (
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <div style={{background:"#fff",borderRadius:18,padding:20,border:"1px solid #E5E7EB",
              display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:12,marginBottom:4}}>
              {[
                ["Total Ordered","#3B82F6",totals.ordered+"m"],
                ["Total Used","#F59E0B",totals.used+"m"],
                ["Total Leftover","#10B981",totals.leftover+"m"],
                ["Utilisation","#8B5CF6",totals.ordered>0?Math.round((totals.used/totals.ordered)*100)+"%":"—"],
              ].map(([l,c,v])=>(
                <div key={l} style={{background:"#F9FAFB",borderRadius:12,padding:"14px 16px",borderLeft:`4px solid ${c}`}}>
                  <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",marginBottom:4}}>{l}</div>
                  <div style={{fontSize:24,fontWeight:800,color:"#111827"}}>{v}</div>
                </div>
              ))}
            </div>
            {orders.map(item=>{
              const ord=Number(item.orderedQty||0), used=Number(item.usedQty||0), left=Math.max(ord-used,0);
              const pct = ord>0?Math.round((used/ord)*100):0;
              return (
                <div key={item.id} style={{background:"#fff",border:"1px solid #E5E7EB",borderRadius:20,padding:20}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:14,flexWrap:"wrap",gap:10}}>
                    <div>
                      <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase",letterSpacing:"0.05em"}}>Style</div>
                      <div style={{fontWeight:800,fontSize:20,color:"#111827"}}>{item.styleNumber}</div>
                      <div style={{color:"#6B7280",fontSize:13,marginTop:2}}>{item.fabric||"—"}</div>
                    </div>
                    <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                      <StatusBadge status={item.currentStatus}/>
                      <div style={{background:"#D1FAE5",color:"#065F46",borderRadius:12,padding:"8px 14px",fontWeight:800,fontSize:15}}>
                        {left}m left
                      </div>
                    </div>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginBottom:12}}>
                    {[["Ordered",ord+"m","#3B82F6"],["Used",used+"m","#F59E0B"],["Leftover",left+"m","#10B981"],
                      ["Usage",pct+"%",pct>90?"#EF4444":pct>70?"#F59E0B":"#10B981"]].map(([l,v,c])=>(
                      <div key={l} style={{background:"#F9FAFB",borderRadius:10,padding:"10px 12px",border:"1px solid #E5E7EB"}}>
                        <div style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>{l}</div>
                        <div style={{fontWeight:800,fontSize:17,marginTop:2,color:c}}>{v}</div>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:"#9CA3AF",marginBottom:5,fontWeight:600}}>
                      <span>Consumption</span><span>{pct}%</span>
                    </div>
                    <ProgressBar pct={pct} color={pct>90?"#EF4444":pct>70?"#F59E0B":"#10B981"} height={8}/>
                  </div>
                  <div style={{marginTop:14,paddingTop:12,borderTop:"1px solid #F3F4F6"}}>
                    <div style={{fontSize:11,color:"#9CA3AF",fontWeight:700,marginBottom:8}}>PRODUCTION PROGRESS</div>
                    <ProductionTimeline item={item}/>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── ACCESSORIES TAB ── */}
        {activeTab==="accessories" && (
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            {orders.map(item=>{
              const filled = Object.values(item.accessories).filter(v=>parseQty(v)>0).length;
              const pct    = Math.round((filled/ACCESSORY_OPTIONS.length)*100);
              const canEditAcc = isAdmin || !item.accessoriesSubmitted;
              return (
                <div key={item.id} style={{background:"#fff",border:"1px solid #E5E7EB",borderRadius:20,padding:20}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12,flexWrap:"wrap",gap:8}}>
                    <div>
                      <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,textTransform:"uppercase"}}>Style</div>
                      <div style={{fontWeight:800,fontSize:18,color:"#111827"}}>{item.styleNumber} <span style={{fontWeight:400,fontSize:13,color:"#9CA3AF"}}>{item.fabric}</span></div>
                    </div>
                    <div style={{display:"flex",gap:8,alignItems:"center"}}>
                      <div style={{fontSize:12,fontWeight:700,color:"#6B7280"}}>{filled}/{ACCESSORY_OPTIONS.length} filled</div>
                      {item.accessoriesSubmitted
                        ? <span style={{fontSize:11,color:"#10B981",fontWeight:700,background:"#D1FAE5",padding:"4px 10px",borderRadius:20}}>✓ Submitted</span>
                        : <span style={{fontSize:11,color:"#F59E0B",fontWeight:700,background:"#FEF3C7",padding:"4px 10px",borderRadius:20}}>Pending</span>}
                    </div>
                  </div>
                  <ProgressBar pct={pct} color={pct===100?"#10B981":"#3B82F6"} height={5}/>
                  <div style={{display:"flex",flexDirection:"column",gap:10,marginTop:14}}>
                    {ACCESSORY_OPTIONS.map(key=>{
                      const val  = item.accessories[key] || "";
                      const num  = parseQty(val);
                      const note = (item.accessoryNotes||{})[key] || "";
                      const unit = INVENTORY_ITEMS.find(i=>i.key===key)?.unit||"pcs";
                      return (
                        <div key={key} style={{border:"1px solid #E5E7EB",borderRadius:14,overflow:"hidden"}}>
                          <div style={{background:"#F3F4F6",borderBottom:"1px solid #E5E7EB",padding:"7px 14px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                            <span style={{fontSize:11,fontWeight:800,color:"#374151",textTransform:"uppercase",letterSpacing:"0.07em"}}>{ACCESSORY_LABELS[key]}</span>
                            {num===0 && <span style={{fontSize:10,color:"#F59E0B",fontWeight:700}}>Not set</span>}
                          </div>
                          <div style={{padding:12,display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                            <div style={{background:"#F9FAFB",borderRadius:10,padding:"10px 12px",border:"1px solid #E5E7EB"}}>
                              <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,marginBottom:8}}>Quantity</div>
                              <div style={{display:"flex",alignItems:"center",gap:8}}>
                                <button disabled={!canEditAcc} onClick={()=>{ if(num>0) updateAccessory(item.id,key,`${num-1} ${unit}`); }}
                                  style={{width:30,height:30,borderRadius:8,border:"1px solid #D1D5DB",
                                    background:canEditAcc?"#F9FAFB":"#F3F4F6",fontWeight:800,fontSize:16,
                                    cursor:canEditAcc?"pointer":"default",display:"flex",alignItems:"center",
                                    justifyContent:"center",color:"#374151",flexShrink:0,opacity:canEditAcc?1:0.5}}>−</button>
                                <div style={{flex:1,textAlign:"center"}}>
                                  <div style={{fontWeight:800,fontSize:18,color:num>0?"#111827":"#D1D5DB"}}>{num>0?num.toLocaleString():"—"}</div>
                                  <div style={{fontSize:10,color:"#9CA3AF",fontWeight:600}}>{unit}</div>
                                </div>
                                <button disabled={!canEditAcc} onClick={()=>{ updateAccessory(item.id,key,`${num+1} ${unit}`); }}
                                  style={{width:30,height:30,borderRadius:8,border:"1px solid #D1D5DB",
                                    background:canEditAcc?"#111827":"#F3F4F6",fontWeight:800,fontSize:16,
                                    cursor:canEditAcc?"pointer":"default",display:"flex",alignItems:"center",
                                    justifyContent:"center",color:canEditAcc?"#fff":"#9CA3AF",flexShrink:0,opacity:canEditAcc?1:0.5}}>+</button>
                              </div>
                              {canEditAcc && (
                                <input type="number" min="0" value={num||""} placeholder="or type qty"
                                  onChange={e=>updateAccessory(item.id,key,e.target.value?`${e.target.value} ${unit}`:"")}
                                  style={{width:"100%",marginTop:8,padding:"6px 8px",border:"1px solid #E5E7EB",
                                    borderRadius:8,fontSize:12,fontWeight:600,color:"#374151",outline:"none",
                                    background:"#fff",textAlign:"center"}}/>
                              )}
                            </div>
                            <div style={{background:"#F9FAFB",borderRadius:10,padding:"10px 12px",border:"1px solid #E5E7EB"}}>
                              <div style={{fontSize:10,color:"#9CA3AF",fontWeight:700,marginBottom:2}}>Customisation</div>
                              <div style={{fontWeight:700,fontSize:13,color:note?"#111827":"#D1D5DB"}}>{note||"—"}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── INVENTORY TAB ── */}
        {activeTab==="inventory" && (
          <InventoryTab orders={orders}/>
        )}

      </div>
    </div>
  );
}
