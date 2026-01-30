import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://gkltrdqvourahdcwbdwy.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrbHRyZHF2b3VyYWhkY3diZHd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk3MzIwMzAsImV4cCI6MjA4NTMwODAzMH0.jzNMm3ehv3GOEliqN4-KBsT-LK1Xbq0asth_6UJqSE4";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/***********************
 * CONFIG
 ***********************/
const WHATSAPP_NUMBER = "5213412401891";

/***********************
 * DOM
 ***********************/
const catalogo = document.getElementById("catalogo");
const estado = document.getElementById("estado");
const buscar = document.getElementById("buscar");
const btnRecargar = document.getElementById("btn_recargar");
const fMarca = document.getElementById("f_marca");
const fTalla = document.getElementById("f_talla");
const btnLimpiar = document.getElementById("btn_limpiar");

document.getElementById("year").textContent = new Date().getFullYear();

let inventario = [];
const seenViews = new Set();

/***********************
 * MARCAS
 ***********************/
const ALL_BRANDS = [
  "Adidas","Aldo","Alexander McQueen","ASICS","Balenciaga","BOSS","Brooks","Burberry",
  "Calvin Klein","Camper","Caterpillar","Champion","Clarks","Columbia","Converse",
  "Crocs","DC Shoes","Diadora","Diesel","Dolce & Gabbana","Dr. Martens","Ecco",
  "Ellesse","Fendi","Fila","GAP","Givenchy","Gucci","Guess","Helly Hansen",
  "Hoka","Jordan","Kappa","Keen","Kenzo","Lacoste","Lanvin","Le Coq Sportif",
  "Louis Vuitton","Lotto","Merrell","Mizuno","New Balance","Nike","Off-White",
  "On Running","Palladium","Prada","Puma","Quiksilver","Reebok","Reef","Rip Curl",
  "Salomon","Saucony","Skechers","Speedo","Steve Madden","Supra","The North Face",
  "Timberland","Tommy Hilfiger","UGG","Umbro","Under Armour","Vans","Veja",
  "Versace","Y-3","Yeezy","Zara"
].sort((a,b)=>a.localeCompare(b,"es"));

/***********************
 * HELPERS
 ***********************/
function normalizar(txt){
  return (txt ?? "")
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"")
    .trim();
}

function getQueryParam(name){
  try{
    const u = new URL(window.location.href);
    return u.searchParams.get(name) || "";
  }catch{ return ""; }
}

function makeWhatsAppLink(modelo, marca){
  const msg = `¡Hola! Me interesa adquirir el modelo ${modelo} de la marca ${marca}`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

/***********************
 * EVENTOS (stats)
 ***********************/
async function trackEvent(type, item){
  try{
    await supabase.from("events").insert([{
      type,
      product_id: item?.id ?? null,
      brand: item?.marca ?? null,
      model: item?.modelo ?? null
    }]);
  }catch(e){
    console.warn("trackEvent error:", e?.message || e);
  }
}

/***********************
 * TALLAS
 ***********************/
function generarTallas(texto){
  if(!texto) return [];
  const clean = texto.replace(/\s/g,"").replace(/—/g,"-").replace(/–/g,"-");
  const partes = clean.split(",");

  const set = new Set();
  for(const p0 of partes){
    const p = p0.trim();
    if(!p) continue;

    if(p.includes("-")){
      const [aRaw,bRaw] = p.split("-");
      const a = Number(aRaw);
      const b = Number(bRaw);
      if(Number.isFinite(a) && Number.isFinite(b)){
        for(let t=a; t<=b+1e-9; t+=0.5){
          const v = Math.round(t*2)/2;
          set.add(v % 1 === 0 ? String(v.toFixed(0)) : String(v.toFixed(1)));
        }
      }
    } else {
      const n = Number(p);
      if(Number.isFinite(n)){
        const v = Math.round(n*2)/2;
        set.add(v % 1 === 0 ? String(v.toFixed(0)) : String(v.toFixed(1)));
      }
    }
  }
  return [...set].sort((x,y)=> Number(x) - Number(y));
}

/***********************
 * FOTOS (Supabase)
 ***********************/
function parseFotos(images){
  if(!images) return [];
  if(Array.isArray(images)) return images.filter(Boolean).map(s=>String(s).trim()).filter(Boolean);
  return String(images).split("|").map(s=>s.trim()).filter(Boolean);
}

/***********************
 * CARGAR INVENTARIO (Supabase)
 ***********************/
async function cargarInventario(){
  try{
    estado.textContent = "Cargando inventario…";

    const { data, error } = await supabase
      .from("products")
      .select("id,brand,model,color,sizes,images,active")
      .eq("active", true)
      .order("model", { ascending: true });

    if(error) throw error;

    inventario = (data || [])
      .map(r => ({
        id: r.id,
        marca: (r.brand ?? "").trim(),
        modelo: (r.model ?? "").trim(),
        color: (r.color ?? "").trim(),
        tallas_texto: (r.sizes ?? "").trim(),
        tallas_auto: generarTallas((r.sizes ?? "").trim()),
        fotos: parseFotos(r.images),
      }))
      .filter(x => x.modelo);

    inventario.sort((a,b)=>{
      const m = a.modelo.localeCompare(b.modelo,"es",{sensitivity:"base"});
      if(m !== 0) return m;
      return a.marca.localeCompare(b.marca,"es",{sensitivity:"base"});
    });

    cargarFiltros();
    render();
  }catch(err){
    console.error(err);
    inventario = [];
    catalogo.innerHTML = "";
    estado.textContent = "❌ Error cargando catálogo (Supabase).";
  }
}

/***********************
 * FILTROS
 ***********************/
function cargarFiltros(){
  fMarca.innerHTML = ["Todas", ...ALL_BRANDS].map(m => `<option value="${m}">${m}</option>`).join("");

  const opts = ["Todas"];
  for(let t=12; t<=30; t+=0.5){
    const v = Math.round(t*2)/2;
    opts.push(v % 1 === 0 ? String(v.toFixed(0)) : String(v.toFixed(1)));
  }
  fTalla.innerHTML = opts.map(t => `<option value="${t}">${t}</option>`).join("");
}

function filtrar(){
  const q = normalizar(buscar.value);
  const marca = fMarca.value;
  const talla = fTalla.value;

  return inventario.filter(i=>{
    if(marca !== "Todas" && i.marca !== marca) return false;
    if(talla !== "Todas" && !i.tallas_auto.includes(talla)) return false;
    if(!q) return true;

    // ✅ Ahora sí incluye color en el buscador
    return normalizar(`${i.marca} ${i.modelo} ${i.color} ${i.tallas_texto}`).includes(q);
  });
}

/***********************
 * GALERÍA: puntitos + swipe + click
 ***********************/
function buildDots(count){
  const dots = document.createElement("div");
  dots.className = "dots";
  for(let i=0;i<count;i++){
    const d = document.createElement("div");
    d.className = "dot" + (i===0 ? " active" : "");
    dots.appendChild(d);
  }
  return dots;
}
function setActiveDot(dotsEl, idx){
  if(!dotsEl) return;
  dotsEl.querySelectorAll(".dot").forEach((d,i)=> d.classList.toggle("active", i===idx));
}
function showImage(imgEl, dotsEl, fotos, idx){
  if(!imgEl || !Array.isArray(fotos) || fotos.length===0) return;
  const safeIdx = ((idx % fotos.length) + fotos.length) % fotos.length;
  imgEl.dataset.i = String(safeIdx);
  imgEl.src = fotos[safeIdx];
  setActiveDot(dotsEl, safeIdx);
}
function attachSwipe(thumbEl, imgEl, dotsEl, fotos){
  let startX = 0, startY = 0, tracking = false;
  const threshold = 30;
  const maxVertical = 50;

  thumbEl.addEventListener("touchstart", (e)=>{
    if(!e.touches || e.touches.length !== 1) return;
    tracking = true;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  thumbEl.addEventListener("touchend", (e)=>{
    if(!tracking) return;
    tracking = false;
    const t = e.changedTouches && e.changedTouches[0];
    if(!t) return;

    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if(Math.abs(dx) < threshold) return;
    if(Math.abs(dy) > maxVertical) return;

    const cur = Number(imgEl.dataset.i || "0");
    const next = dx < 0 ? cur + 1 : cur - 1;
    showImage(imgEl, dotsEl, fotos, next);
  }, { passive: true });
}

/***********************
 * RENDER
 ***********************/
function render(){
  const lista = filtrar();
  catalogo.innerHTML = "";
  estado.textContent = `Mostrando ${lista.length} tenis.`;

  if(!lista.length){
    const empty = document.createElement("div");
    empty.style.gridColumn = "1 / -1";
    empty.style.color = "#666";
    empty.textContent = "No hay modelos que coincidan con tus filtros.";
    catalogo.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();

  for(const item of lista){
    const card = document.createElement("div");
    card.className = "card";

    const thumb = document.createElement("div");
    thumb.className = "thumb";

    // ✅ Vista (1 vez por producto por sesión)
    if(item.id && !seenViews.has(item.id)){
      seenViews.add(item.id);
      trackEvent("view", item);
    }

    if(item.fotos.length > 0){
      const img = document.createElement("img");
      img.alt = item.modelo || "Tenis";
      img.dataset.i = "0";

      const dots = item.fotos.length > 1 ? buildDots(item.fotos.length) : null;
      showImage(img, dots, item.fotos, 0);

      img.addEventListener("error", ()=>{
        thumb.innerHTML = "";
        const fb = document.createElement("div");
        fb.className = "fallback";
        fb.textContent = "👟";
        thumb.appendChild(fb);
      });

      img.addEventListener("click", ()=>{
        if(item.fotos.length <= 1) return;
        const cur = Number(img.dataset.i || "0");
        showImage(img, dots, item.fotos, cur + 1);
      });

      if(item.fotos.length > 1) attachSwipe(thumb, img, dots, item.fotos);

      thumb.appendChild(img);
      if(dots) thumb.appendChild(dots);
    } else {
      const fb = document.createElement("div");
      fb.className = "fallback";
      fb.textContent = "👟";
      thumb.appendChild(fb);
    }

    const title = document.createElement("h3");
    title.className = "model";
    title.textContent = item.modelo;

    const pills = document.createElement("div");
    pills.className = "pills";

    const pMarca = document.createElement("span");
    pMarca.className = "pill";
    pMarca.textContent = item.marca || "—";
    pills.appendChild(pMarca);

    // ✅ Color visible (para que cliente lo vea y para “confianza”)
    if(item.color){
      const pColor = document.createElement("span");
      pColor.className = "pill";
      pColor.textContent = item.color;
      pills.appendChild(pColor);
    }

    const tallas = document.createElement("p");
    tallas.className = "tallas";
    tallas.innerHTML = `<strong>Tallas:</strong> ${item.tallas_texto || "—"}`;

    const wa = document.createElement("a");
    wa.className = "wa";
    wa.target = "_blank";
    wa.textContent = "Pedir por WhatsApp";
    wa.href = makeWhatsAppLink(item.modelo, item.marca);

    // ✅ Click WhatsApp
    wa.addEventListener("click", ()=>{
      trackEvent("wa_click", item);
    });

    card.appendChild(thumb);
    card.appendChild(title);
    card.appendChild(pills);
    card.appendChild(tallas);
    card.appendChild(wa);

    frag.appendChild(card);
  }

  catalogo.appendChild(frag);
}

/***********************
 * EVENTOS
 ***********************/
buscar.addEventListener("input", render);
btnRecargar.addEventListener("click", cargarInventario);
[fMarca, fTalla].forEach(el => el.addEventListener("change", render));
btnLimpiar.addEventListener("click", ()=>{
  buscar.value = "";
  fMarca.value = "Todas";
  fTalla.value = "Todas";
  render();
});

/***********************
 * START
 ***********************/
const q = getQueryParam("q");
if(q) buscar.value = q;
cargarInventario();