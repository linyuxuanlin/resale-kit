// Deterministic, evidence-bound listing drafts. No network, inferred specs, or publication.
export const CATEGORY={camera:['相机','Camera'],lens:['镜头','Lens'],phone:['手机','Phone'],tablet:['平板电脑','Tablet'],computer:['电脑','Computer'],reader:['电子阅读器','E-reader'],audio:['音频设备','Audio equipment'],accessory:['电子配件','Accessory'],other:['数码商品','Electronics']};
export const CONDITION={sealed:['原封未拆（卖家确认）','Factory sealed (seller confirmed)'],like_new:['接近全新（按卖家描述）','Like-new condition (seller description)'],used_good:['二手，正常使用痕迹','Used, normal signs of use'],used_fair:['二手，明显使用痕迹','Used, noticeable signs of use'],faulty:['有故障或不完整','Faulty or incomplete'],unknown:['使用状态未确认','Condition not confirmed']};
export const CONDITION_CHOICES=Object.entries(CONDITION).map(([id,labels])=>({id,zh:labels[0],en:labels[1]}));
const MAX_TEXT=5000,MAX_ITEMS=50;
const trim=s=>typeof s==='string'?s.trim():'';
// Ignore blanks, default-ignorable Unicode (incl. Hangul fillers), controls and
// unattached combining marks only when testing visibility. Retain every original
// character when meaningful text is present (including ZWJ and diacritics).
const invisible=/[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{M}\p{Z}\u2800]/gu;
export const hasVisibleText=s=>typeof s==='string'&&s.replace(invisible,'').length>0;
const visible=s=>hasVisibleText(s)?s:'';
export const hasFactText=f=>[f?.value,f?.zh,f?.en].some(hasVisibleText);
const hasName=s=>/[\p{L}\p{N}]/u.test(s.replace(invisible,''));
export function visibleRowNumbers(input){
 const keep=(group,row)=>group==='specs'?hasFactText(row?.name)||hasFactText(row?.value):hasFactText(row);
 return Object.fromEntries(['specs','functions','accessories','defects'].map(group=>[
  group,(input[group]||[]).flatMap((row,i)=>keep(group,row)?[i+1]:[])
 ]));
}
function bounded(s,label){if(s!=null&&typeof s!=='string')throw Error(label+' must be text');if(trim(s).length>MAX_TEXT)throw Error(label+' exceeds text limit');return trim(s)}
function list(a,label){if(a==null)return [];if(!Array.isArray(a)||a.length>MAX_ITEMS)throw Error(label+' must be an array with at most '+MAX_ITEMS+' entries');return a;}
function fact(f,label){if(f==null)return null;if(typeof f!=='object'||Array.isArray(f))throw Error(label+' must contain a value and explicit confirmation');const value=visible(bounded(f.value,label)),zh=visible(bounded(f.zh,label+' zh')),en=visible(bounded(f.en,label+' en'));if(!value&&!zh&&!en)return null;return {value,zh,en,confirmed:f.confirmed===true}}
function labelFact(f,lang){if(!f?.confirmed)return null;
 if(lang==='zh')return f.zh||f.value||f.en;
 return f.en||f.value||f.zh;
}
function origin(f,lang){if(!f)return '';const v=labelFact(f,lang);if(!v)return '';const localized=lang==='zh'?f.zh:f.en;return localized||v;}
function textItem(x,label){if(typeof x!=='object'||!x||Array.isArray(x))throw Error(label+' must be a confirmed object');return fact(x,label)}
const median=a=>{const sorted=[...a].sort((x,y)=>x-y),n=sorted.length;return n%2?sorted[Math.floor(n/2)]:(sorted[n/2-1]+sorted[n/2])/2};
export const currencies=Object.freeze(['CNY','USD','HKD','EUR','GBP','JPY','SGD','VND','AUD','CAD','KRW']);
export function validateAmount(n, code, raw) {
 if(typeof n!=='number'||!Number.isFinite(n)||n<=0||n>1e9)throw Error('Price must be a positive finite number');
 if(!currencies.includes(code))throw Error('Unknown currency');
 const digits=['JPY','KRW','VND'].includes(code) ? 0 : 2;
 // Multiplication by 100 can give a fractional result even for valid cents (e.g. 0.29).
 // Check the browser's decimal text too. Number conversion alone can absorb extra digits.
 const [base,exponent='0']=(raw??String(n)).toLowerCase().split('e');
 const decimal=base.indexOf('.');
 const coefficients=base.replace('.','');
 let end=coefficients.length;
 while(end>0 && coefficients[end-1]==='0')end--;
 const places=end-(decimal<0?base.length:decimal)-Number(exponent);
 if(places>digits||Number(n.toFixed(digits))!==n)throw Error(digits?'Price allows at most two decimal places':'Price must be a whole currency unit');
 return n;
}
function date(s){const d=bounded(s,'date');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error('Use a valid YYYY-MM-DD date');return d}
export function normalize(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Listing input must be an object');
 const category=input.category;if(typeof category!=='string'||!Object.hasOwn(CATEGORY,category))throw Error('Select a supported category');
 const brand=fact(input.brand,'brand'),model=fact(input.model,'model');
 const specs=list(input.specs,'specs').map((s,i)=>{if(!s||typeof s!=='object'||Array.isArray(s))throw Error('spec '+i+' invalid');const name=fact(s.name,'spec name'),value=fact(s.value,'spec value');return {name,value,confirmed:s.confirmed===true&&name?.confirmed===true&&value?.confirmed===true}}).filter(s=>s.name||s.value);
 const condition=input.condition??{id:'unknown',confirmed:false};if(!Object.hasOwn(CONDITION,condition.id))throw Error('Select a supported condition');
 const functions=list(input.functions,'functions').map((f,i)=>{
  if(!f||!['passed','failed','not_tested'].includes(f.result))throw Error('Function test '+i+' has invalid result');
  const name=fact(f,'function test');
  if(f.confirmed===true||f.result==='failed'){
   const labels=[name?.value,name?.zh,name?.en].filter(Boolean);
   if(!labels.length||labels.some(label=>!hasName(label)))throw Error('Function test needs a name');
  }
  return name && {...name,result:f.result};
 }).filter(Boolean);
 const accessories=list(input.accessories,'accessories').map((a,i)=>textItem(a,'accessory '+i)).filter(Boolean);
 const defects=list(input.defects,'defects').map((a,i)=>{
  const defect=textItem(a,'defect '+i);
  if(a.confirmed===true&&!defect)throw Error('Confirmed defect needs a description');
  return defect;
 }).filter(Boolean);
 const defectAssessment=input.defectAssessment??'unknown';if(!['unknown','known','none_seen'].includes(defectAssessment))throw Error('Invalid defect assessment');
 const inspected=input.inspected===true,defectConfirmed=input.defectConfirmed===true;
 if(defectAssessment==='none_seen'&&(!inspected||!defectConfirmed||defects.length))throw Error('Reporting no visible defects requires confirmed inspection and no reported defects');
 if(defectAssessment==='known'&&!defects.some(d=>d?.confirmed))throw Error('At least one confirmed defect is required');
 const notes=fact(input.notes,'notes');
 const price=input.price==null?null:{amount:validateAmount(input.price.amount,input.price.currency),currency:input.price.currency,confirmed:input.price.confirmed===true};
 const market=list(input.market,'market').map(m=>({amount:validateAmount(m.amount,m.currency),currency:m.currency,date:date(m.date),source:bounded(m.source,'market source'),comparable:m.comparable===true,confirmed:m.confirmed===true}));if(market.some(m=>!m.source))throw Error('Each observed market price needs a source label');
 const photoNotes=list(input.photoNotes,'photo notes').map((x,i)=>bounded(x,'photo note '+i)).filter(Boolean);
 return {category,brand,model,specs,condition:{id:condition.id,confirmed:condition.confirmed===true},functions,accessories,defects,defectAssessment,inspected,defectConfirmed,notes,price,market,photoNotes};
}
function quality(g){
 const omitted=[],todo=[];
 for(const [k,f] of [['brand',g.brand],['model',g.model]])if(!f?.confirmed){todo.push(k+' not confirmed');if(f)omitted.push(k)}
 g.specs.forEach((s,i)=>{if(!s.confirmed)omitted.push('spec '+(i+1))});
 g.functions.forEach((x,i)=>{if(!x.confirmed||!x.value&&!x.zh&&!x.en)omitted.push('function test '+(i+1))});
 g.accessories.forEach((x,i)=>{if(!x?.confirmed)omitted.push('accessory '+(i+1))});
 g.defects.forEach((x,i)=>{if(!x?.confirmed){omitted.push('unconfirmed defect '+(i+1));todo.push('Inspect and confirm possible defect '+(i+1)+' before publishing')}});
 if(!g.condition.confirmed||g.condition.id==='unknown')todo.push('Confirm physical condition');
 if(g.condition.confirmed&&['sealed','like_new'].includes(g.condition.id)&&g.defects.some(d=>d?.confirmed))todo.push('Reconcile high condition grade with confirmed defects; keep defects disclosed');
 if(g.condition.confirmed&&g.condition.id!=='faulty'&&g.functions.some(x=>x.confirmed&&x.result==='failed'))todo.push('Reconcile condition grade with failed function tests; keep failures disclosed');
 if(g.defectAssessment==='unknown'||!g.defectConfirmed)todo.push('Inspect visible defects and confirm');
 if(!g.functions.some(x=>x.confirmed&&x.result!=='not_tested'))todo.push('Perform and record relevant function tests, or state they were not tested');
 if(!g.accessories.some(x=>x?.confirmed))todo.push('Confirm what is included; no accessories assumed');
 if(g.price&&!g.price.confirmed)omitted.push('asking price');
 if(g.notes&&!g.notes.confirmed)omitted.push('notes');
 return {omitted,todo};
}
const moneyText=(p,locale)=>new Intl.NumberFormat(locale,{style:'currency',currency:p.currency}).format(p.amount);
function marketSummary(g){
 // Do not normalize currencies or suggest a valuation. Only summarize user-selected comparable data in each currency.
 const by={};for(const p of g.market.filter(p=>p.confirmed&&p.comparable)){(by[p.currency]??=[]).push(p)}
 return Object.entries(by).map(([currency,rows])=>({currency,count:rows.length,low:Math.min(...rows.map(x=>x.amount)),high:Math.max(...rows.map(x=>x.amount)),median:median(rows.map(x=>x.amount)),sources:rows.map(x=>({date:x.date,source:x.source,amount:x.amount})),disclaimer:'User-supplied observations only; not independently verified market valuation.'}));
}
function buildLanguage(g,lang){
 const zh=lang==='zh',idx=zh?0:1;
 const ident=[origin(g.brand,lang),origin(g.model,lang)].filter(Boolean).join(' ');
 const title=[ident,CATEGORY[g.category][idx],zh?'二手商品':'Second-hand listing'].filter(Boolean).join(' · ').slice(0,160);
 const lines=[],condition=g.condition.confirmed?CONDITION[g.condition.id][idx]:CONDITION.unknown[idx];
 lines.push((zh?'商品：':'Item: ')+(ident||CATEGORY[g.category][idx]));
 lines.push((zh?'使用状态：':'Condition: ')+condition);
 const specs=g.specs.filter(x=>x.confirmed).map(s=>origin(s.name,lang)+': '+origin(s.value,lang));
 if(specs.length){lines.push('',zh?'已确认规格':'Confirmed specifications',...specs.map(x=>'• '+x))}
 const f=g.functions.filter(x=>x.confirmed&&labelFact(x,lang));if(f.length){const names=zh?{passed:'卖家测试通过',failed:'卖家测试未通过',not_tested:'未测试'}:{passed:'seller test passed',failed:'seller test failed',not_tested:'not tested'};lines.push('',zh?'功能检查':'Function checks',...f.map(x=>'• '+origin(x,lang)+': '+names[x.result]))}else lines.push('',zh?'功能检查：未提供已确认的测试记录。':'Function checks: no confirmed test record provided.');
 const acc=g.accessories.filter(x=>x?.confirmed).map(x=>origin(x,lang));
 lines.push('',zh?'随附物品':'Included items',...(acc.length?acc.map(x=>'• '+x):[zh?'尚未确认；不默认包含任何配件。':'Not confirmed; no accessories assumed.']));
 const de=g.defects.filter(x=>x?.confirmed).map(x=>origin(x,lang));
 lines.push('',zh?'已知问题 / 瑕疵':'Known issues / defects',...(de.length?de.map(x=>'• '+x):[g.defectAssessment==='none_seen'&&g.inspected&&g.defectConfirmed?(zh?'卖家检查时未发现可见瑕疵；不代表无潜在问题。':'No visible defects observed during the seller’s inspection; this does not rule out hidden issues.'):(zh?'尚未确认，发布前需检查。':'Not confirmed; inspect before publication.')]));
 if(g.notes?.confirmed)lines.push('',(zh?'补充说明：':'Additional details: ')+origin(g.notes,lang));
 if(g.price?.confirmed)lines.push('',(zh?'卖家标价：':'Seller asking price: ')+moneyText(g.price,zh?'zh-CN':'en-US'));
 lines.push('',zh?'以上为卖家确认信息；请在成交前核实具体状况。':'Based on seller-confirmed information; verify the specific condition before purchase.');
 const needsTranslation=[g.brand,g.model,...g.specs.flatMap(x=>[x.name,x.value]),...g.functions,...g.accessories,...g.defects,g.notes].filter(f=>f?.confirmed&&!(zh?f.zh:f.en)).length;
 return {title,description:lines.join('\n'),translationNote:needsTranslation?(zh?'未提供中文的事实保留卖家原文，未自动改写。':'Facts without an English translation retain the seller’s original wording; no translation was invented.'):null};
}
export function createDraft(input){
 const g=normalize(input),q=quality(g);
 return {version:'0.1.0',generatedAt:new Date().toISOString(),status:'draft_requires_user_review',source:'Seller-confirmed facts only; no inferred specifications, automated valuation or publication.',listing:{zh:buildLanguage(g,'zh'),en:buildLanguage(g,'en')},facts:g,review:{...q,photoNotes:g.photoNotes,required:['Verify the exact product in the original photographs; add close-ups of defects and accessories.','Verify facts, asking price, and actual condition before using this draft.','Do not hide or retouch defects. Keep original photo files.']},market:marketSummary(g)};
}
export function markdown(r){return ['# 商品草稿 / Listing draft','Status: needs seller review','', '## 中文',r.listing.zh.title,'',r.listing.zh.description,r.listing.zh.translationNote||'','','## English',r.listing.en.title,'',r.listing.en.description,r.listing.en.translationNote||'','','## Review before posting',...r.review.todo.map(x=>'- '+x),...r.review.omitted.map(x=>'- Omitted: '+x),...r.review.required.map(x=>'- '+x),'','## Market observations (not a valuation)',...r.market.map(m=>'- '+m.currency+': '+m.count+' comparable observations; low '+m.low+', median '+m.median+', high '+m.high+'; '+m.disclaimer),'','## Photo notes',...r.review.photoNotes.map(x=>'- '+x)].join('\n')}
