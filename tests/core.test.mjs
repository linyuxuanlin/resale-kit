import test from 'node:test';import assert from 'node:assert/strict';import {createDraft,markdown} from '../src/core.mjs';
const f=(value,confirmed=true,zh,en)=>({value,confirmed,zh,en});
const sample={category:'camera',brand:f('Example'),model:f('C-100'),condition:{id:'used_fair',confirmed:true},specs:[{name:f('Sensor',true,'传感器','Sensor'),value:f('20 MP'),confirmed:true},{name:f('Video'),value:f('8K',false),confirmed:true}],defectAssessment:'known',defectConfirmed:true,inspected:true,defects:[f('Scratch on top plate',true,'顶部有划痕','Scratch on top plate')],functions:[{...f('Power on',true,'开机','Power on'),result:'passed'},{...f('Video recording'),result:'not_tested'}],accessories:[f('Battery',true,'电池','Battery'),f('Box',false)],price:{amount:1200,currency:'CNY',confirmed:true},market:[{amount:1000,currency:'CNY',date:'2026-12-29',source:'Seller observation A',confirmed:true,comparable:true},{amount:1400,currency:'CNY',date:'2026-12-29',source:'Seller observation B',confirmed:true,comparable:true},{amount:5,currency:'USD',date:'2026-12-29',source:'Unverified',confirmed:false,comparable:true}]};
test('bilingual output preserves confirmed facts and defects; no inferred specification or accessory',()=>{
 const r=createDraft(sample);assert.match(r.listing.zh.title,/Example C-100/);assert.match(r.listing.zh.description,/顶部有划痕/);assert.match(r.listing.en.description,/Scratch on top plate/);assert.match(r.listing.en.description,/Video recording: not tested/);assert.doesNotMatch(r.listing.en.description,/8K|Box/);assert.ok(r.review.omitted.includes('spec 2'));assert.equal(r.status,'draft_requires_user_review');assert.equal(r.market[0].median,1200);assert.equal(r.market.length,1);assert.match(markdown(r),/not a valuation/);
});
test('unknown facts stay unknown, unconfirmed identity and price excluded',()=>{
 const r=createDraft({category:'lens',brand:f('Unverified',false),price:{amount:2000,currency:'CNY',confirmed:false}});
 assert.doesNotMatch(r.listing.zh.description,/Unverified|2,000/);assert.match(r.listing.zh.description,/尚未确认/);assert.match(r.listing.en.description,/no confirmed test record/);assert.ok(r.review.todo.includes('brand not confirmed'));
});
test('no visible defects requires confirmed inspection; known issues require confirmed detail',()=>{
 assert.throws(()=>createDraft({category:'camera',defectAssessment:'none_seen'}),/confirmed inspection/);
 assert.throws(()=>createDraft({category:'camera',defectAssessment:'known',defects:[f('damage',false)]}),/confirmed defect/);
 const r=createDraft({category:'camera',defectAssessment:'none_seen',defectConfirmed:true,inspected:true});
 assert.match(r.listing.en.description,/does not rule out hidden issues/);
});
test('bilingual fallback preserves original wording instead of semantic invention',()=>{
 const r=createDraft({category:'phone',notes:f(' écran rayé '),condition:{id:'unknown',confirmed:false}});
 assert.match(r.listing.en.description,/écran rayé/);assert.match(r.listing.en.translationNote,/no translation was invented/);
});
test('reject invalid prices/dates/formats and oversized input',()=>{
 assert.throws(()=>createDraft({category:'camera',price:{amount:-2,currency:'CNY'}}),/positive/);
 assert.throws(()=>createDraft({category:'camera',market:[{amount:5,currency:'CNY',date:'2026-02-31',source:'test'}]}),/valid/);
 assert.throws(()=>createDraft({category:'camera',brand:{value:'a'.repeat(5001)}}),/limit/);
 assert.throws(()=>createDraft({category:'invalid'}),/category/);
});
