(() => {
  'use strict';
  const R=window.RRA,$=R.$;
  $('start-offline-btn').addEventListener('click',()=>R.game.startGame(false,Date.now()));
  $('open-p2p-btn').addEventListener('click',()=>{$('main-buttons').hidden=true;$('p2p-panel').hidden=false;$('p2p-status').textContent='Выбери роль';});
  $('back-menu-btn').addEventListener('click',()=>{R.p2p.close();$('p2p-panel').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=true;$('role-select').hidden=false;$('main-buttons').hidden=false;$('room-code-out').value='';$('room-code-in').value='';});
  $('restart-btn').addEventListener('click',()=>{if(R.network.active&&R.network.dc&&R.network.dc.readyState==='open'){const seed=Math.floor(Math.random()*1e9);R.p2p.send({type:'start',seed});R.game.startGame(true,seed);}else R.game.startGame(false,Date.now());});
  $('go-menu-btn').addEventListener('click',()=>{if(R.network.active)R.p2p.close();R.game.toMenu();$('main-buttons').hidden=false;$('p2p-panel').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=true;$('role-select').hidden=false;});
  $('btn-create-room').addEventListener('click',R.p2p.create);$('btn-join-room').addEventListener('click',R.p2p.join);$('join-room-btn').addEventListener('click',R.p2p.connect);$('copy-room-code-btn').addEventListener('click',()=>R.copyBox('room-code-out'));
  $('room-code-in').addEventListener('input',event=>{event.target.value=event.target.value.replace(/\D/g,'').slice(0,6);});
  $('room-code-in').addEventListener('keydown',event=>{if(event.key==='Enter')R.p2p.connect();});
})();
