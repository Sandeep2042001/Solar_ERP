// Embeddable solar savings calculator: <div id="solar-calculator"></div><script src=".../widget.js" data-key="..."></script>
// Renders inside a Shadow DOM so the host website's CSS is not affected.
const JS = String.raw`(function(){
var s=document.currentScript; var key=s.getAttribute('data-key'); var base=new URL(s.src).origin;
var price=Number(s.getAttribute('data-price-per-kw')||55000), tariff=Number(s.getAttribute('data-tariff')||7);
var host=document.getElementById(s.getAttribute('data-target')||'solar-calculator'); if(!host){host=document.createElement('div');s.parentNode.insertBefore(host,s);}
var root=host.attachShadow({mode:'open'});
var inr=function(n){return '₹'+Math.round(n).toLocaleString('en-IN')};
root.innerHTML='<style>:host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,sans-serif}.c{max-width:420px;border:1px solid #dfe5ec;border-radius:12px;padding:20px;background:#fff;color:#172b4d}h3{margin:0 0 4px;font-size:18px;color:#0b1f3a}p{margin:0 0 14px;font-size:13px;color:#5e6c84}label{display:block;font-size:12px;color:#5e6c84;margin:10px 0 4px}input{width:100%;padding:9px 10px;border:1px solid #dfe5ec;border-radius:8px;font-size:14px}button{margin-top:14px;width:100%;padding:11px;border:0;border-radius:8px;background:#006d44;color:#fff;font-size:14px;font-weight:600;cursor:pointer}.r{margin-top:14px;background:#f5f7fa;border-radius:8px;padding:12px;font-size:13px}.r div{display:flex;justify-content:space-between;padding:3px 0}.b{font-weight:700;color:#006d44}.m{font-size:12px;margin-top:8px}.e{color:#dc2626}</style><div class="c"><h3>Solar savings calculator</h3><p>See your system size, subsidy and savings in seconds.</p><label>Monthly electricity bill (₹)</label><input id="bill" inputmode="numeric" value="3000"><div class="r" id="res"></div><div id="f"><label>Your name</label><input id="name"><label>Mobile number</label><input id="mobile" inputmode="numeric" maxlength="13"><label>City</label><input id="city"><button id="go">Get a free site survey</button><div class="m" id="msg"></div></div></div>';
var $=function(id){return root.getElementById(id)};
function calc(){var bill=Number($('bill').value)||0;var units=bill/tariff;var kw=Math.max(1,Math.round(units/120*2)/2);var cost=kw*price;var sub=Math.min(78000,Math.min(kw,2)*30000+Math.max(0,Math.min(kw,3)-2)*18000);var save=kw*1500*tariff;
$('res').innerHTML='<div><span>Recommended system</span><b>'+kw+' kW</b></div><div><span>Approx. cost</span><span>'+inr(cost)+'</span></div><div><span>PM Surya Ghar subsidy</span><span>− '+inr(sub)+'</span></div><div><span>Your effective cost</span><span class="b">'+inr(cost-sub)+'</span></div><div><span>Yearly savings</span><span>'+inr(save)+'</span></div><div><span>Payback</span><span>'+(save?((cost-sub)/save).toFixed(1):'-')+' years</span></div>';return {bill:bill,kw:kw}}
$('bill').addEventListener('input',calc);calc();
$('go').addEventListener('click',function(){var c=calc();$('msg').className='m';$('msg').textContent='Sending…';
fetch(base+'/api/widget/lead',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key,name:$('name').value,mobile:$('mobile').value,city:$('city').value,bill:c.bill,kw:c.kw,note:'Bill ₹'+c.bill})}).then(function(r){return r.json()}).then(function(d){if(d.ok){$('f').innerHTML='<p class="b" style="margin-top:14px">Thank you! Our team will call you shortly.</p>'}else{$('msg').className='m e';$('msg').textContent=d.error||'Please try again.'}}).catch(function(){$('msg').className='m e';$('msg').textContent='Network error. Please try again.'})});
})();`;

export function GET() {
  return new Response(JS, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
}
