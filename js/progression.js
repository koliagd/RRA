(() => {
  'use strict';
  const R=window.RRA,STORAGE_KEY='rra-progression-v1';
  const skins=[
    {id:'red',name:'Классическое',price:0,main:'#d62828',accent:'#fcbf49',leaf:'#2ecc71'},
    {id:'blue',name:'Черничное',price:15,main:'#3867d6',accent:'#70a1ff',leaf:'#20bf6b'},
    {id:'gold',name:'Золотое',price:35,main:'#f9c74f',accent:'#f9844a',leaf:'#43aa8b'},
    {id:'mint',name:'Мятное',price:60,main:'#43aa8b',accent:'#90be6d',leaf:'#f9c74f'}
  ];
  const known=new Set(skins.map(skin=>skin.id));
  let warned=false;
  const state={balance:0,totalCarrots:0,ownedSkins:['red'],equippedSkin:'red'};
  function reportStorageError(error,action){
    console.error(`Не удалось ${action} сохранение магазина:`,error);
    if(!warned){warned=true;R.showToast('Не удалось сохранить прогресс магазина в этом браузере');}
  }
  function persist(candidate){
    try{localStorage.setItem(STORAGE_KEY,JSON.stringify(candidate));return true;}
    catch(error){reportStorageError(error,'обновить');return false;}
  }
  function apply(candidate){Object.assign(state,candidate);}
  function load(){
    let raw;
    try{raw=localStorage.getItem(STORAGE_KEY);}
    catch(error){reportStorageError(error,'прочитать');return;}
    if(raw===null)return;
    try{
      const saved=JSON.parse(raw);
      if(!saved||typeof saved!=='object'||Array.isArray(saved))throw new TypeError('Неверный формат прогресса');
      const owned=Array.isArray(saved.ownedSkins)?[...new Set(saved.ownedSkins.filter(id=>known.has(id)))]:['red'];
      if(!owned.includes('red'))owned.unshift('red');
      const balance=Number.isSafeInteger(saved.balance)&&saved.balance>=0?saved.balance:0;
      const totalCarrots=Number.isSafeInteger(saved.totalCarrots)&&saved.totalCarrots>=balance?saved.totalCarrots:balance;
      const equippedSkin=owned.includes(saved.equippedSkin)?saved.equippedSkin:'red';
      apply({balance,totalCarrots,ownedSkins:owned,equippedSkin});
    }catch(error){console.error('Не удалось прочитать сохранённый прогресс магазина:',error);R.showToast('Сохранение магазина повреждено — начат новый прогресс');}
  }
  function addCarrot(){
    const candidate={...state,balance:state.balance+1,totalCarrots:state.totalCarrots+1};
    persist(candidate);apply(candidate);return state.balance;
  }
  function buyOrEquip(id){
    const skin=skins.find(item=>item.id===id);
    if(!skin)return{ok:false,reason:'unknown'};
    if(state.ownedSkins.includes(id)){
      const candidate={...state,equippedSkin:id};persist(candidate);apply(candidate);return{ok:true,equipped:true};
    }
    if(state.balance<skin.price)return{ok:false,reason:'carrots'};
    const candidate={...state,balance:state.balance-skin.price,ownedSkins:[...state.ownedSkins,id],equippedSkin:id};
    persist(candidate);apply(candidate);return{ok:true,equipped:true};
  }
  load();
  R.progression={skins,state,addCarrot,buyOrEquip};
})();
