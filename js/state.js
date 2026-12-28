(() => {
  'use strict';
  const R=window.RRA;
  R.constants={APPLE_R:.66,GRAV:-46,JUMP_F:15.8,BLOCK_H:1.45,LANE_SPACING:2.8,TABLE_HALF_W:4.2};
  R.LANES=[-2.8,0,2.8];
  R.laneNumToX=l=>(l-2)*2.8;
  R.network={active:false,host:false,pc:null,dc:null,rival:{x:0,prevX:0,y:.66,sliding:false,score:0,alive:true},lastSync:0};
})();
