/* ÖZAY GRUP | Ön hesap araçları. No network requests until explicit WhatsApp handoff. */
(function () {
  'use strict';
  const fmt = (n, digits=2) => new Intl.NumberFormat('tr-TR',{maximumFractionDigits:digits}).format(n);
  const tl = n => fmt(n)+' TL';
  function val(v,k,min,max,integer=false,optional=false) {
    const raw=String(v[k]??'').trim();
    if(optional && raw==='') return null;
    const n=Number(raw);
    if(raw==='' || !Number.isFinite(n) || n<min || n>max || (integer && !Number.isInteger(n))) throw new Error('Lütfen bütün gerekli alanları belirtilen aralıkta doldurun.');
    return n;
  }
  function price(v,items) {
    let sum=0, entered=0;
    for(const [key,qty] of items) {
      if(qty===0) continue;
      const r=val(v,key,0,100000000,false,true);
      if(r!==null) {sum+=qty*r;entered++;}
    }
    const required=items.filter(x=>x[1]>0).length;
    if(!entered) return 'Fiyat hesaplanmadı; birim fiyatlar girilmedi.';
    return (entered===required?'Girilen fiyatlarla ön toplam: ':'Yalnızca fiyatı girilen kalemlerin ara toplamı: ')+tl(sum)+(entered===required?'':' (eksik fiyatlar var)')+'. KDV ve belirtilmeyen işler dahil değildir.';
  }
  function camera(v) {
    const n=val(v,'count',1,64,true), b=val(v,'bitrate',0.25,25), days=val(v,'days',1,90,true), hours=val(v,'hours',1,24);
    const raw=n*b*3600*hours*days/8000000, cap=raw/0.8;
    const channels=[4,8,16,32,64].find(x=>x>=n);
    return ['Kamera: '+n+' adet; '+fmt(b)+' Mbit/sn/kamera; '+fmt(hours)+' saat/gün; '+days+' gün.',
      'Yaklaşık video verisi: '+fmt(raw)+' TB; %20 boş kapasite payıyla hedef nominal disk kapasitesi: '+fmt(cap)+' TB.',
      'Kayıt cihazı: en az '+channels+' kanal; toplam tahmini video akışı '+fmt(n*b)+' Mbit/sn (yerel ağ, internet hızı değildir).',
      'Sabit ortalama bit hızı varsayımıdır. Ses, değişken bit hızı, disk biçimlendirme, kayıt cihazı disk desteği ve gerçek görüntü ayarları keşifte kontrol edilir.',
      price(v,[['cameraRate',n],['recorderRate',1],['otherRate',1]])];
  }
  function irrigation(v) {
    const area=val(v,'area',1,100000), supply=val(v,'supply',1,1000), heads=val(v,'heads',0,2000,true), emitters=val(v,'emitters',0,10000,true);
    const headRate=heads?val(v,'headRate',0.1,100):0, dripRate=emitters?val(v,'dripRate',0.1,30):0;
    if(heads+emitters===0) throw new Error('En az bir fıskiye veya damlatıcı adedi girin.');
    const usable=supply*0.8, perHead=heads?Math.floor((usable+1e-9)/headRate):0, perDrip=emitters?Math.floor((usable+1e-9)/(dripRate/60)):0;
    if((heads&&perHead<1)||(emitters&&perDrip<1)) throw new Error('Tek bir başlığın debisi bile %20 pay ayrılan mevcut su debisini aşıyor. Su kaynağını ve çalışma basıncını yeniden değerlendirin.');
    const a=heads?Math.ceil(heads/perHead):0, d=emitters?Math.ceil(emitters/perDrip):0;
    return ['Bahçe: '+fmt(area)+' m²; ölçülen kaynak debisi '+fmt(supply)+' L/dk; %20 pay sonrası '+fmt(usable)+' L/dk.',
      'Fıskiye: '+heads+' adet, '+fmt(heads*headRate)+' L/dk toplam; en az '+a+' bölge. Damlatıcı: '+emitters+' adet, '+fmt(emitters*dripRate/60)+' L/dk toplam; en az '+d+' bölge.',
      'Ön tahmin: en az '+(a+d)+' ayrı vana bölgesi (fıskiye ve damla ayrı, sırayla çalışır).',
      'Bu yalnızca debi hesabıdır. Basınç kaybı, boru çapı, eğim, başlık yerleşimi ve su kaynağı sürekliliği gerçek keşifte doğrulanmalıdır; alan tek başına başlık sayısını belirlemez.',
      price(v,[['areaRate',area],['otherRate',1]])];
  }
  function electrical(v) {
    const rows=[['linye','linyeRate','Linye'],['sorti','sortiRate','Sorti'],['pano','panoRate','Pano'],['montaj','montajRate','Ek montaj']];
    const items=[],out=[];
    for(const [key,rate,label] of rows) {
      const q=val(v,key,0,10000,true);
      items.push([rate,q]); if(q>0) { const r=val(v,rate,0,100000000,false,true);out.push(label+': '+q+' adet'+(r===null?' (fiyat girilmedi)':' × '+tl(r)+' = '+tl(q*r))); }
    }
    const other=val(v,'otherRate',0,100000000,false,true);
    if(other!==null && other>0) {items.push(['otherRate',1]);out.push('Diğer işçilik: '+tl(other));}
    if(!out.length) throw new Error('En az bir iş kalemi veya diğer işçilik tutarı girin.');
    out.push(price(v,items),'Linye ve sorti kapsamları çakışmamalı; ek montaj yalnızca diğer kalemlerde bulunmayan işler içindir. Malzeme, KDV ve keşif hariçtir. Bu hesap kesin teklif değildir.');
    return out;
  }
  const calculators={camera,irrigation,electrical};
  const services={camera:'Kamera ve Alarm',irrigation:'Otomatik Sulama',electrical:'Elektrik Tesisatı'};
  if(typeof module==='object' && module.exports){module.exports=calculators;return;}
  document.querySelectorAll('[data-ozay-calc]').forEach(root=>{
    const kind=root.getAttribute('data-ozay-calc'), fn=calculators[kind];
    if(!fn)return;
    const fields=Array.from(root.querySelectorAll('[data-key]')), output=root.querySelector('[data-calc-result]'), run=root.querySelector('[data-calc-run]'), send=root.querySelector('[data-calc-send]');
    let lines=null, handoff=null;
    const releaseHandoff=()=>{
      if(!handoff)return;
      if(handoff.timer!==null)window.clearTimeout(handoff.timer);
      handoff=null;
      send.disabled=!lines;
    };
    window.addEventListener('pageshow',event=>{if(event.persisted)releaseHandoff();});
    document.addEventListener('visibilitychange',()=>{
      if(!handoff||!handoff.started)return;
      if(document.visibilityState==='hidden')handoff.hidden=true;
      else if(document.visibilityState==='visible'&&handoff.hidden)releaseHandoff();
    });
    run.disabled=false;
    const invalidate=()=>{lines=null;send.disabled=true;output.textContent='Hesaplamak için değerleri kontrol edip Ön hesap yap düğmesine basın.';};
    root.addEventListener('input',invalidate);root.addEventListener('change',invalidate);
    run.addEventListener('click',()=>{
      lines=null;send.disabled=true;
      const values={};for(const f of fields){if(!f.reportValidity()) {output.textContent='Lütfen işaretli alanı düzeltin.';return;}values[f.dataset.key]=f.value;}
      try{lines=fn(values);output.textContent='';const ul=document.createElement('ul');for(const line of lines){const li=document.createElement('li');li.textContent=line;ul.appendChild(li);}output.appendChild(ul);send.disabled=!!handoff;}
      catch(e){output.textContent=e.message;}
    });
    send.addEventListener('click',()=>{
      if(!lines||handoff)return;
      const request={started:false,hidden:false,timer:null};
      handoff=request;
      send.disabled=true;
      const msg=['Merhaba ÖZAY GRUP, aşağıdaki ön hesap için keşif ve teklif istiyorum.','Hizmet: '+services[kind],...lines,'Proje konumu: (mesajı göndermeden önce ekleyiniz)'].join('\n');
      const destination='https://wa.me/905384843479?text='+encodeURIComponent(msg);
      const go=()=>{
        if(handoff!==request||request.started)return;
        request.started=true;
        if(request.timer!==null)window.clearTimeout(request.timer);
        // Keep the lock until a real return, or allow retry if navigation fails.
        try{window.location.assign(destination);}catch(error){releaseHandoff();}
      };
      request.timer=window.setTimeout(go,700);
      try{if(typeof window.ozayTrack!=='function'||!window.ozayTrack('whatsapp_quote_opened',{service:services[kind],form_type:'calculator'},go))go();}catch(e){go();}
    });
  });
}());
