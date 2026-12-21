const goods={Kirschtomaten:['g','Obst & Gemüse'],Parmesan:['g','Kühlregal',100],Penne:['g','Vorrat',500],Sahne:['ml','Kühlregal',200],Olivenöl:['ml','Vorrat'],Lachsfilet:['g','Kühlregal'],Zitronen:['Stück','Obst & Gemüse'],Kartoffeln:['g','Obst & Gemüse'],Zucchini:['Stück','Obst & Gemüse'],Kichererbsen:['Dose','Vorrat'],Spinat:['g','Obst & Gemüse']};
const cookbook=[
  ['Cremige Pasta mit Ofentomaten','pasta',20,'Vegetarisch',620,23,{Kirschtomaten:300, Parmesan:40, Penne:200, Sahne:100, Olivenöl:15},[
    ['Tomaten rösten','Tomaten halbieren und mit Öl bei 220 °C im heißen Ofen rösten.',900,'Kirschtomaten','Olivenöl'],
    ['Penne kochen','In Salzwasser bissfest kochen. Eine Tasse Kochwasser aufheben.',600,'Penne'],
    ['Alles verbinden','Tomaten mit Sahne und Parmesan verrühren. Penne untermischen und mit Kochwasser abschmecken.',0,'Sahne','Parmesan']]],
  ['Lachs mit Zitronenkartoffeln','lachs',35,'Fisch',540,36,{Kartoffeln:500,Zitronen:1,Lachsfilet:300,Olivenöl:20},[
    ['Kartoffeln rösten','Spalten mit Öl und Zitronensaft bei 200 °C backen.',1200,'Kartoffeln','Olivenöl','Zitronen'],
    ['Lachs garen','Filets auf die Kartoffeln legen und vollständig durchgaren.',900,'Lachsfilet']]],
  ['Kichererbsen-Bowl','bowl',15,'Vegan',410,18,{Kichererbsen:1,Spinat:100,Zitronen:1,Olivenöl:15},[
    ['Kichererbsen rösten','Abgießen und mit etwas Öl knusprig braten.',480,'Kichererbsen','Olivenöl'],
    ['Anrichten','Spinat waschen, mit Kichererbsen mischen und Zitrone darüberpressen.',0,'Spinat','Zitronen']]],
  ['Zucchini-Pasta','',18,'Vegetarisch',520,17,{Zucchini:1,Sahne:100,Penne:200,Parmesan:30},[
    ['Penne kochen','In Salzwasser bissfest kochen.',600,'Penne'],
    ['Sauce zubereiten','Zucchini hobeln und anbraten. Sahne und Parmesan einrühren und mit den Nudeln mischen.',300,'Zucchini','Sahne','Parmesan']]]
];
function day(offset=0){
  const date=new Date();
  date.setDate(date.getDate()+offset);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function household(){
  return {
    people:2,trips:2,tastes:['Vegetarisch'],started:false,theme:'auto',contrast:false,
    recipes:cookbook.map(([name,image,time,tag,kcal,protein,needs,steps])=>({name,image,time,tag,kcal,protein,needs,steps})),
    plans:[{name:'Feierabendküche',ids:[0,1,2]},{name:'Grüne Woche',ids:[2,3,0]}],active:0,
    pantry:{Penne:500,Sahne:200,Olivenöl:250,Zucchini:1,Kartoffeln:500,Spinat:100},
    expires:{Zucchini:day(1),Sahne:day(2)},custom:{},list:[],log:[],expenses:[{name:'Wochenmarkt',amount:18.4,date:day()}],
    favorites:[],ratings:{},follow:false,discarded:[],votes:{},poll:null,name:'Alex',nutrition:true,costs:true
  };
}
let home=household();
const unit=name=>goods[name]?.[0]??home.custom[name]??'Stück';
const plan=()=>home.plans[home.active];
const number=value=>value.toLocaleString('de-DE',{maximumFractionDigits:2});
const amount=(name,value)=>`${number(value)} ${unit(name)}`;
const required=(id,name)=>home.recipes[id].needs[name]*home.people/2;
function missing(ids){
  const totals=new Map();
  for(const id of ids)for(const name of Object.keys(home.recipes[id].needs))totals.set(name,(totals.get(name)||0)+required(id,name));
  return [...totals].map(([name,qty])=>[name,qty-(home.pantry[name]||0)]).filter(([,qty])=>qty>0);
}
function addItem(name,qty,manual=false){
  const found=home.list.find(item=>item.name===name);
  if(found){
    const next=manual?found.qty+qty:Math.max(found.qty,qty);
    if(next>found.qty)found.checked=false;
    found.qty=next;
  }else home.list.push({name,qty,checked:false});
}
function shopFor(ids){
  for(const [name,qty] of missing(ids))addItem(name,qty);
}
function pack({name,qty}){
  const size=goods[name]?.[2]||1;
  return Math.ceil(qty/size)*size;
}
function checkout(){
  for(const item of home.list.filter(item=>item.checked))home.pantry[item.name]=(home.pantry[item.name]||0)+pack(item);
  home.list=home.list.filter(item=>!item.checked);
}
function cook(id){
  const recipe=home.recipes[id];
  for(const name of Object.keys(recipe.needs)){
    home.pantry[name]=Math.max(0,(home.pantry[name]||0)-required(id,name));
    if(!home.pantry[name])delete home.expires[name];
  }
  home.log.push({id,date:day(),people:home.people});
  if(plan().ids[0]===id)plan().ids.push(plan().ids.shift());
}