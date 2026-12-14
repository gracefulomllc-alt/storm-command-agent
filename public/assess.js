// Rule-of-thumb roof damage estimate from a /api/lookup result. Not a measurement.
(function(){
  var M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function nice(d){var p=String(d).split('-');return M[Number(p[1])-1]+' '+Number(p[2])+', '+p[0];}
  // Rule-of-thumb damage estimate. Not a measurement: reports are single points and hail swaths are narrow.
  function assess(d){
    function hailP(sz){ return sz>=2.5?0.92: sz>=2?0.88: sz>=1.75?0.78: sz>=1.5?0.65: sz>=1.25?0.5: sz>=1?0.35: sz>=0.75?0.12: 0.03; }
    function near(mi){ return mi<=1?1: mi<=3?0.7: 0.4; }
    var miss=1, top=null, big=0;
    var byDay={};  // several reports on one day are one storm: keep the strongest
    (d.hail.list||[]).forEach(function(r){
      var p=hailP(Number(r.sizeInches)||0)*near(Number(r.distMi)||5);
      if(!byDay[r.date]||p>byDay[r.date].p) byDay[r.date]={p:p,r:r};
      if(Number(r.sizeInches)>big && Number(r.distMi)<=3) big=Number(r.sizeInches);
    });
    Object.keys(byDay).forEach(function(k){ var e=byDay[k]; miss*=(1-e.p); if(!top||e.p>top.p) top=e; });
    var hailPct=1-miss, windMiss=1, windTop=0;
    (d.wind.list||[]).forEach(function(r){
      var base = r.kind==='wind damage' ? 0.3 : (r.mph>=70?0.35: r.mph>=62?0.22: 0.12);
      var p=base*near(Number(r.distMi)||5); windMiss*=(1-p); if(r.mph>windTop) windTop=r.mph;
    });
    var windPct=1-windMiss, p=1-(1-hailPct)*(1-windPct);
    var age=d.homeAgeYears; if(age!=null){ p*= age>=20?1.15: age<=8?0.85: 1; }
    p=Math.min(p,0.92);
    var pct=Math.round(p*100);
    var band = pct>=70?'Very high': pct>=45?'High': pct>=20?'Moderate': 'Low';
    var why=[];
    if(top && top.p>=0.1) why.push('Largest nearby hail: '+top.r.sizeInches+'" on '+nice(top.r.date)+', '+top.r.distMi+' mi away.');
    if(windTop) why.push('Strongest wind report nearby: '+windTop+' mph.');
    if(age!=null && age>=20) why.push('Older homes (about '+age+' years) have older roofs, which bruise and crack more easily.');
    if(age!=null && age<=8) why.push('Newer homes usually have newer roofs, which hold up better.');
    if(d.warningCount) why.push(d.warningCount+' severe storm warning'+(d.warningCount===1?'':'s')+' covered this spot.');
    var look=[];
    if(big>=1) look.push('Shingles: dark round bruises or soft spots, shiny spots where granules were knocked off, and cracks. Press gently; a bruise feels like a soft apple.');
    if(big>=1) look.push('Soft metals: dents in roof vents, flashing, ridge vents, gutters, downspouts and the AC unit fins. Dents confirm hail size.');
    if(big>=1.5) look.push('Heavy hail: cracked or punctured shingles, broken skylights, dented garage door and siding, torn window screens and chewed paint on the fence.');
    if(big>0&&big<1) look.push('Small hail: usually cosmetic. Check soft metals and gutters first; if those are clean, the roof likely is too.');
    if(windTop||(d.wind.list||[]).length) look.push('Wind: creased or missing shingles, lifted tabs, exposed nails, missing ridge caps, and fallen limbs or fence panels.');
    if(age!=null && age>=20) look.push('Age: curled or brittle shingles, bare spots, and old repairs. Older roofs often fail on small hits.');
    if(!look.length) look.push('No hail or wind reports nearby. Check only if the homeowner has seen damage, such as leaks or missing shingles.');
    return {pct:pct, band:band, why:why, look:look};
  }
  window.GKAssess = assess;
})();
