(() => {
  'use strict';
  const R=window.RRA,$=R.$;
  function renderShop(){
    const {state,skins}=R.progression;
    $('shop-balance').textContent=String(state.balance);$('shop-total').textContent=String(state.totalCarrots);$('menu-carrots').textContent=String(state.totalCarrots);
    $('skin-list').replaceChildren(...skins.map(skin=>{
      const owned=state.ownedSkins.includes(skin.id),equipped=state.equippedSkin===skin.id,button=document.createElement('button');
      button.type='button';button.className='skin-card';button.dataset.skin=skin.id;
      button.innerHTML=`<span class="skin-preview" style="--skin-main:${skin.main};--skin-accent:${skin.accent}"></span><span class="skin-info"><strong>${skin.name}</strong><small>${equipped?'Выбран':owned?'Куплен':`🥕 ${skin.price}`}</small></span><span class="skin-action">${equipped?'✓':owned?'Выбрать':'Купить'}</span>`;
      button.setAttribute('aria-pressed',String(equipped));return button;
    }));
  }
  R.actors.player.setSkin(R.progression.skins.find(skin=>skin.id===R.progression.state.equippedSkin));
  $('start-offline-btn').addEventListener('click',()=>R.game.startGame(false,Date.now()));
  $('open-p2p-btn').addEventListener('click',()=>{$('main-buttons').hidden=true;$('p2p-panel').hidden=false;$('p2p-status').textContent='Выбери роль';});
  $('open-shop-btn').addEventListener('click',()=>{renderShop();$('main-buttons').hidden=true;$('shop-panel').hidden=false;});
  $('shop-back-btn').addEventListener('click',()=>{$('shop-panel').hidden=true;$('main-buttons').hidden=false;});
  $('skin-list').addEventListener('click',event=>{const button=event.target.closest('button[data-skin]');if(!button)return;const result=R.progression.buyOrEquip(button.dataset.skin);if(!result.ok){R.showToast(result.reason==='carrots'?'Не хватает морковок для покупки':'Этот облик недоступен');return;}const skin=R.progression.skins.find(item=>item.id===R.progression.state.equippedSkin);R.actors.player.setSkin(skin);renderShop();});
  $('back-menu-btn').addEventListener('click',()=>{R.p2p.close();$('p2p-panel').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=true;$('role-select').hidden=false;$('main-buttons').hidden=false;$('room-code-out').value='';$('room-code-in').value='';});
  $('restart-btn').addEventListener('click',()=>{if(R.network.active&&R.network.dc&&R.network.dc.readyState==='open'){const seed=Math.floor(Math.random()*1e9);R.p2p.send({type:'start',seed});R.game.startGame(true,seed);}else R.game.startGame(false,Date.now());});
  $('go-menu-btn').addEventListener('click',()=>{if(R.network.active)R.p2p.close();R.game.toMenu();$('main-buttons').hidden=false;$('p2p-panel').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=true;$('role-select').hidden=false;});
  $('btn-create-room').addEventListener('click',R.p2p.create);$('btn-join-room').addEventListener('click',R.p2p.join);$('join-room-btn').addEventListener('click',R.p2p.connect);$('copy-room-code-btn').addEventListener('click',()=>R.copyBox('room-code-out'));
  $('room-code-in').addEventListener('input',event=>{event.target.value=event.target.value.replace(/\D/g,'').slice(0,6);});
  $('room-code-in').addEventListener('keydown',event=>{if(event.key==='Enter')R.p2p.connect();});
  $('pause-btn').addEventListener('click',()=>R.game.setPaused(true));
  $('pause-resume-btn').addEventListener('click',()=>R.game.setPaused(false));
  $('pause-menu-btn').addEventListener('click',()=>{if(R.network.active)R.p2p.close();R.game.setPaused(false);R.game.toMenu();$('main-buttons').hidden=false;$('p2p-panel').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=true;$('role-select').hidden=false;});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&R.game.isPlaying&&!R.game.state.paused)R.game.setPaused(true);});
  // Полный экран: та же кнопка на всей странице (хаб, меню и игра), иконка меняется в fullscreenchange.
  const fsBtn=$('fs-btn'),fsRoot=document.documentElement||null;
  function syncFsBtn(){if(!fsBtn)return;const on=!!(document.fullscreenElement||document.webkitFullscreenElement);fsBtn.textContent=on?'✕':'⛶';fsBtn.setAttribute('aria-label',on?'Выйти из полноэкранного режима':'На весь экран');}
  if(fsBtn){if(!fsRoot||!(fsRoot.requestFullscreen||fsRoot.webkitRequestFullscreen))fsBtn.hidden=true;
    fsBtn.addEventListener('click',async()=>{try{if(document.fullscreenElement||document.webkitFullscreenElement){if(document.exitFullscreen)await document.exitFullscreen();else if(document.webkitExitFullscreen)document.webkitExitFullscreen();}else if(fsRoot){if(fsRoot.requestFullscreen){const pr=fsRoot.requestFullscreen({navigationUI:'hide'});if(pr&&pr.catch)pr.catch(()=>{});}else fsRoot.webkitRequestFullscreen();}}catch(e){}syncFsBtn();});
    document.addEventListener('fullscreenchange',syncFsBtn);document.addEventListener('webkitfullscreenchange',syncFsBtn);syncFsBtn();}
  renderShop();
})();
