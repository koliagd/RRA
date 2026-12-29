(() => {
  'use strict';
  const R=window.RRA,$=R.$,net=R.network;
  const TRACKERS=['wss://tracker.openwebtorrent.com','wss://tracker.webtorrent.dev','wss://tracker.btorrent.xyz'];
  const peers=new Set(),trackers=new Set(),receivedOffers=new Set();
  let sessionActive=false,infoHash='',peerId='',roomCode='',connectedPeer=null,joinTimeout=null;
  const rtcConfig={iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]};
  const setStatus=text=>{$('p2p-status').textContent=text;};
  const randomBytes=length=>crypto.getRandomValues(new Uint8Array(length));
  const toBinary=bytes=>String.fromCharCode(...bytes);
  const fromBinary=text=>Uint8Array.from(text,char=>char.charCodeAt(0)&255);
  const toHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const randomId=()=>toBinary(randomBytes(20));
  async function roomHash(code){const input=new TextEncoder().encode(`RRA-room:${code}`),digest=await crypto.subtle.digest('SHA-1',input);return toBinary(new Uint8Array(digest));}
  function closePeer(record){clearTimeout(record.timer);record.channel?.close();record.pc.ondatachannel=null;record.pc.onconnectionstatechange=null;record.pc.close();peers.delete(record);if(net.host&&record.offerId)receivedOffers.delete(record.offerId);}
  function closeTrackers(){for(const tracker of trackers){clearInterval(tracker.announceTimer);clearInterval(tracker.offerTimer);tracker.ws.onopen=null;tracker.ws.onmessage=null;tracker.ws.onerror=null;tracker.ws.onclose=null;tracker.ws.close();}trackers.clear();}
  function close(){
    sessionActive=false;clearTimeout(joinTimeout);joinTimeout=null;closeTrackers();
    for(const peer of [...peers])closePeer(peer);
    receivedOffers.clear();connectedPeer=null;net.dc=null;net.pc=null;net.active=false;net.host=false;
  }
  function send(message){if(net.dc?.readyState==='open')net.dc.send(JSON.stringify(message));}
  function receive(message){
    if(message.type==='start')R.game.startGame(true,message.seed);
    else if(message.type==='state'){net.rival.x=message.x;net.rival.y=message.y;net.rival.sliding=!!message.sliding;net.rival.score=message.score;$('rival-score-val').textContent=Math.floor(message.score);}
    else if(message.type==='crash'){net.rival.alive=false;net.rival.score=message.score;$('rival-score-val').textContent=Math.floor(message.score);$('rival-badge').textContent=message.badge||'Выбыл!';$('rival-badge').style.background='#ff4757';R.actors.rival.root.visible=R.actors.rival.shadow.visible=false;}
  }
  function waitForIce(pc){
    if(pc.iceGatheringState==='complete')return Promise.resolve();
    return new Promise(resolve=>{
      let done=false;
      const finish=()=>{if(done)return;done=true;pc.removeEventListener('icegatheringstatechange',check);clearTimeout(timer);resolve();};
      const check=()=>{if(pc.iceGatheringState==='complete')finish();};
      const timer=setTimeout(finish,8000);
      pc.addEventListener('icegatheringstatechange',check);
    });
  }
  function createPeer(tracker,offerId=''){
    const pc=new RTCPeerConnection(rtcConfig),record={pc,tracker,offerId,channel:null,timer:null};
    peers.add(record);net.pc=pc;
    pc.onconnectionstatechange=()=>{
      if(['failed','closed'].includes(pc.connectionState)){
        if(record===connectedPeer)disconnectPeer(record);
        else closePeer(record);
      }
    };
    record.timer=setTimeout(()=>{if(record!==connectedPeer)closePeer(record);},25000);
    return record;
  }
  function disconnectPeer(record){
    if(record!==connectedPeer||!sessionActive)return;
    net.active=false;net.rival.alive=false;
    R.actors.rival.root.visible=R.actors.rival.shadow.visible=false;
    $('rival-badge').textContent='Связь потеряна';$('rival-badge').style.background='#ff4757';
    setStatus('Связь с соперником потеряна. Можно продолжить в одиночку.');
  }
  function connected(record,channel){
    record.channel=channel;
    channel.onopen=()=>{
      if(!sessionActive||connectedPeer){channel.close();return;}
      connectedPeer=record;clearTimeout(joinTimeout);joinTimeout=null;
      closeTrackers();
      for(const peer of [...peers])if(peer!==record)closePeer(peer);
      net.dc=channel;net.pc=record.pc;net.active=true;
      $('p2p-rival-hud').hidden=false;$('rival-badge').textContent='В игре';$('rival-badge').style.background='#2ed573';
      R.showToast('P2P подключено напрямую!');
      if(net.host){const seed=Math.floor(Math.random()*1e9);send({type:'start',seed});R.game.startGame(true,seed);}
    };
    channel.onclose=()=>disconnectPeer(record);
    channel.onmessage=event=>{try{receive(JSON.parse(event.data));}catch(error){console.warn('Invalid P2P message',error);}};
  }
  function announce(tracker,offers,event){
    if(tracker.ws.readyState!==WebSocket.OPEN)return;
    tracker.ws.send(JSON.stringify({action:'announce',info_hash:infoHash,peer_id:peerId,event,left:1,numwant:offers.length,offers}));
  }
  async function makeOffer(tracker){
    if(!sessionActive||net.host||tracker.sendingOffer||tracker.ws.readyState!==WebSocket.OPEN)return;
    tracker.sendingOffer=true;
    const offerId=randomId(),record=createPeer(tracker,offerId);
    try{
      connected(record,record.pc.createDataChannel('apple'));
      await record.pc.setLocalDescription(await record.pc.createOffer());
      await waitForIce(record.pc);
      if(!sessionActive||tracker.ws.readyState!==WebSocket.OPEN){closePeer(record);return;}
      tracker.offers.set(toHex(fromBinary(offerId)),record);
      announce(tracker,[{offer:record.pc.localDescription,offer_id:offerId}],tracker.announced?'update':'started');
      tracker.announced=true;
    }catch(error){closePeer(record);if(sessionActive)console.warn('WebRTC offer failed',error);}
    finally{tracker.sendingOffer=false;}
  }
  async function answerOffer(tracker,message){
    const offerKey=toHex(fromBinary(message.offer_id));
    if(!sessionActive||!net.host||connectedPeer||peers.size||receivedOffers.has(offerKey))return;
    receivedOffers.add(offerKey);
    const record=createPeer(tracker,offerKey);
    try{
      tracker.busy=true;
      record.pc.ondatachannel=event=>connected(record,event.channel);
      await record.pc.setRemoteDescription(message.offer);
      await record.pc.setLocalDescription(await record.pc.createAnswer());
      await waitForIce(record.pc);
      if(!sessionActive||tracker.ws.readyState!==WebSocket.OPEN){closePeer(record);return;}
      tracker.ws.send(JSON.stringify({action:'announce',info_hash:infoHash,peer_id:peerId,to_peer_id:message.peer_id,answer:record.pc.localDescription,offer_id:message.offer_id}));
      setStatus('Соперник найден — соединяемся напрямую…');
    }catch(error){closePeer(record);receivedOffers.delete(offerKey);if(sessionActive)console.warn('WebRTC answer failed',error);}
    finally{tracker.busy=false;}
  }
  function handleTrackerMessage(tracker,event){
    let message;
    try{message=JSON.parse(event.data);}catch(error){console.warn('Invalid tracker response',error);return;}
    if(message.info_hash&&message.info_hash!==infoHash)return;
    if(message.peer_id===peerId)return;
    if(message['failure reason']){console.warn('Tracker rejected room announce:',message['failure reason']);setStatus('Трекер отклонил комнату: '+message['failure reason']);return;}
    if(message.action==='announce'&&message.complete!=null){
      tracker.announced=true;
      if(net.host&&!connectedPeer)setStatus(`Комната ${roomCode} готова — жди соперника`);
      else if(!net.host&&!connectedPeer)setStatus(`Ищем комнату ${roomCode}…`);
    }
    if(message.offer&&message.peer_id)answerOffer(tracker,message);
    if(message.answer&&message.peer_id){
      const record=tracker.offers.get(toHex(fromBinary(message.offer_id)));
      if(record){record.pc.setRemoteDescription(message.answer).catch(error=>{closePeer(record);console.warn('WebRTC answer rejected',error);});setStatus('Соперник найден — соединяемся напрямую…');}
    }
  }
  function connectTracker(url){
    let ws;
    try{ws=new WebSocket(url);}catch(error){console.warn('Tracker unavailable',url,error);return null;}
    const tracker={url,ws,offers:new Map(),announced:false,sendingOffer:false,busy:false};
    trackers.add(tracker);
    ws.onopen=()=>{
      if(!sessionActive){ws.close();return;}
      if(net.host){
        announce(tracker,[],'started');
        tracker.announceTimer=setInterval(()=>announce(tracker,[],'update'),60000);
        tracker.ready=true;setStatus(`Подключились к ${[...trackers].filter(item=>item.ready).length} трекерам — ждём соперника`);
      }else{
        tracker.ready=true;setStatus(`Ищем комнату ${roomCode} через ${[...trackers].filter(item=>item.ready).length} трекера…`);
        makeOffer(tracker);
        tracker.offerTimer=setInterval(()=>makeOffer(tracker),7000);
      }
    };
    ws.onmessage=event=>handleTrackerMessage(tracker,event);
    ws.onerror=()=>{if(sessionActive)console.warn('WebTorrent tracker connection failed:',url);};
    ws.onclose=()=>{
      clearInterval(tracker.announceTimer);clearInterval(tracker.offerTimer);trackers.delete(tracker);
      for(const record of [...peers])if(record.tracker===tracker&&record!==connectedPeer)closePeer(record);
      if(sessionActive&&trackers.size===0)setStatus('Не удалось подключиться к торрент-трекерам. Попробуй ещё раз.');
    };
    return tracker;
  }
  async function start(code,host){
    close();sessionActive=true;roomCode=code;net.host=host;net.active=false;peerId=randomId();
    setStatus('Подключаемся к WebTorrent-трекерам…');
    try{infoHash=await roomHash(code);}catch(error){close();setStatus('Для P2P нужна защищённая страница (HTTPS).');R.showToast('WebRTC доступен только на HTTPS или localhost');return;}
    for(const url of TRACKERS)connectTracker(url);
    joinTimeout=setTimeout(()=>{if(sessionActive&&!connectedPeer){if(!host){closeTrackers();for(const peer of [...peers])closePeer(peer);sessionActive=false;}setStatus(host?'Пока никто не подключился. Покажи другу код комнаты.':'Комната не найдена или соединение блокирует сеть. Проверь код и попробуй снова.');}},60000);
  }
  function create(){
    if(!window.RTCPeerConnection||!window.WebSocket){R.showToast('WebRTC и WebSocket не поддерживаются браузером');return;}
    const code=String(100000+(randomBytes(4)[0]*65536+randomBytes(4)[1]*256+randomBytes(4)[2])%900000);
    $('role-select').hidden=true;$('host-flow').hidden=false;$('guest-flow').hidden=true;$('room-code-out').value=code;
    start(code,true);
  }
  function join(){close();$('role-select').hidden=true;$('host-flow').hidden=true;$('guest-flow').hidden=false;$('room-code-in').value='';$('room-code-in').focus();setStatus('Введи шестизначный код комнаты');}
  function connect(){
    const code=$('room-code-in').value.replace(/\D/g,'');
    if(!/^\d{6}$/.test(code)){R.showToast('Введи код из шести цифр');$('room-code-in').focus();return;}
    if(!window.RTCPeerConnection||!window.WebSocket){R.showToast('WebRTC и WebSocket не поддерживаются браузером');return;}
    $('join-room-btn').disabled=true;
    start(code,false).finally(()=>{$('join-room-btn').disabled=false;});
  }
  R.p2p={send,receive,create,connect,join,close};
})();
