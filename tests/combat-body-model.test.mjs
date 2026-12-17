import fixture from './fixtures/player-frame-placement.json' with {type:'json'};
import { PlacePlayerFrame } from '../src/ui/models/PlayerFramePlacement.js';
import { PlayerFrameCalibration as playerFrameCalibration } from '../src/ui/models/PlayerFrameCalibration.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyPlacement, projectBodyBounds } from '../src/ui/models/CombatBodyModel.js';

test('raised weapon alpha does not alter semantic body normalization or feet', () => {
  const placement = {left:128,top:16,width:512,height:512,anchorX:384};
  const idle = bodyPlacement(placement,{headY:203,feetY:464,height:512},261,480);
  const raised = bodyPlacement(placement,{headY:140,feetY:465,height:512},261,480);
  assert.equal(idle.body.headY,raised.body.headY);
  assert.equal(raised.body.feetY,480);
  assert.equal(raised.body.feetY-raised.body.headY,261);
  assert(raised.top+94*raised.height/512<raised.body.headY,'the sword extends above the head');
  const physical=projectBodyBounds(raised.body,{top:30,left:10,right:200,height:200,width:190},768,544);
  assert.equal(physical.headY,30+219*200/544);
  assert.equal(physical.source,'authored');
});

test('missing semantic metadata preserves authored animation placement',()=>{
  const placement={left:1,top:2,width:3,height:4};
  assert.deepEqual(bodyPlacement(placement,null,190,480),placement);
});

import { alternativeCardAnimationFamily } from '../src/model/cardAnimationFamily.js';
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { COMBAT_BODY_LANDMARKS } from '../src/content/combatBodyLandmarks.js';

test(fixture.held.title,()=>{
  const samePaths=new Map();
  for(const classId of fixture.held.classes){
    const {family,heldFrames}=alternativeCardAnimationFamily(classId,{weaponProfile:fixture.held.profile,smashProfile:classId,placementRules:playerPlacementRules});
    for(const frame of Object.values(heldFrames)){
      const calibration=playerFrameCalibration(frame.path);
      assert(calibration&&calibration.scale>0&&calibration.root.every(Number.isFinite));
      assert(calibration.head?.nativeSize.every(value=>value>0));
      const logical=frame.size||fixture.held.defaultLogicalSize;
      const draw=PlacePlayerFrame({frame,calibration,floor:fixture.held.floor,
        referenceBodyHeight:fixture.held.referenceBodyHeight});
      assert(Number.isFinite(draw.head?.y));
      assert(Math.abs(draw.width/logical[0]-draw.height/logical[1])<=Number.EPSILON);
      if(samePaths.has(frame.path))assert.equal(calibration,samePaths.get(frame.path));
      samePaths.set(frame.path,calibration);
    }
    if(classId===fixture.held.reaver){
      const ready=PlacePlayerFrame({frame:family.frames.ready,
        calibration:playerFrameCalibration(family.frames.ready.path),floor:fixture.held.floor,
        referenceBodyHeight:fixture.held.referenceBodyHeight});
      const frame=heldFrames[fixture.held.evade];
      const evade=PlacePlayerFrame({frame,calibration:playerFrameCalibration(frame.path),
        floor:fixture.held.floor,referenceBodyHeight:fixture.held.referenceBodyHeight});
      assert.equal(ready.head.y,fixture.held.readyHead);
      assert.equal(evade.head.y,fixture.held.evadeHead);
      assert(evade.head.y>ready.head.y);
    }
  }
});

test('registered enemy held bodies normalize to their idle while preserving floor480',()=>{
  const paths=Object.keys(COMBAT_BODY_LANDMARKS).filter(path=>path.startsWith('assets/enemy-poses/expansion/'));
  assert(paths.length>0);
  for(const path of paths){
    const body=COMBAT_BODY_LANDMARKS[path];
    const idle=COMBAT_BODY_LANDMARKS[path.replace(/\/[^/]+\.webp$/,'/idle.webp')];
    assert(idle,`${path} idle semantic reference`);
    const reference=idle.feetY-idle.headY;
    const draw=bodyPlacement({left:0,top:0,width:512,height:512,anchorX:256},body,reference,480);
    assert.equal(draw.body.feetY,480);
    assert.equal(draw.body.feetY-draw.body.headY,reference);
    assert(body.headY>=0&&body.headY<body.feetY&&body.feetY<=body.height);
  }
});

import { enemyStanceSprites } from '../src/content/enemyStanceSprites.js';
import { conceptEnemyIds } from '../src/content/enemyExpansion.js';
test('all enemy species have semantic metadata for idle and every held stance',()=>{
  for(const [id,stances] of Object.entries(enemyStanceSprites))for(const pose of new Set(['idle',...Object.values(stances)])){
    const path=`assets/enemy-poses/expansion/${id}/${pose}.webp`;
    assert(COMBAT_BODY_LANDMARKS[path],`${path} missing semantic head/body anchor`);
    // The Codex concept frames (2026-11-18) carry alpha-measured landmarks (head = top of the opaque silhouette, feet = the 480 floor) until a visual review promotes them.
    assert.equal(COMBAT_BODY_LANDMARKS[path].confidence,conceptEnemyIds.includes(id)?'alpha-measured':'visual-reviewed');
  }
});
