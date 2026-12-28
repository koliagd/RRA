(() => {
  'use strict';
  const R=window.RRA;
  function init(){R.world.resize();window.addEventListener('resize',R.world.resize,{passive:true});window.addEventListener('orientationchange',()=>setTimeout(R.world.resize,100),{passive:true});if(window.visualViewport)window.visualViewport.addEventListener('resize',R.world.resize,{passive:true});R.loop.animate();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
