// Semantic landmarks are source-raster pixels, independently of alpha bounds.
// Weapons, spell effects and transparent canvas never define the head or feet.
// `poseScale` lets squatting/crouching/defeated poses stay anatomically proportioned
// instead of ballooning to standing height; `lockIdlePixelScale` locks 1:1 source pixel
// density to the standing idle pose.
export function bodyScaleFactor(referenceHeight, landmarks, poseScale = 1, lockIdlePixelScale = false)
{
    const safePose = Number.isFinite(poseScale) && poseScale > 0 ? poseScale : 1;
    if (lockIdlePixelScale)
    {
        return safePose;
    }
    const body = landmarks ? landmarks.feetY - landmarks.headY : 0;
    return referenceHeight > 0 && body > 0
        ? (referenceHeight * safePose) / body
        : safePose;
}

function hasBodyLandmarks(landmarks)
{
    return Boolean(landmarks)
        && landmarks.feetY > landmarks.headY
        && landmarks.height > 0;
}

export function bodyResize(placement, landmarks, referenceHeight, poseScale = 1, lockIdlePixelScale = false)
{
    if (!hasBodyLandmarks(landmarks))
    {
        return { ...placement };
    }
    const sourceFeet = placement.top + landmarks.feetY * (placement.height / landmarks.height);
    return bodyPlacement(placement, landmarks, referenceHeight, sourceFeet, poseScale, lockIdlePixelScale);
}

export function bodyPlacement(placement, landmarks, referenceHeight, targetFeet, poseScale = 1, lockIdlePixelScale = false)
{
    if (!hasBodyLandmarks(landmarks))
    {
        return { ...placement };
    }
    const safePose = Number.isFinite(poseScale) && poseScale > 0 ? poseScale : 1;
    const sourceScale = placement.height / landmarks.height;
    const head = placement.top + landmarks.headY * sourceScale;
    const feet = placement.top + landmarks.feetY * sourceScale;
    const factor = lockIdlePixelScale
        ? safePose
        : (referenceHeight * safePose) / (feet - head);
    const anchorX = placement.anchorX ?? placement.left + placement.width / 2;
    return {
        ...placement,
        left: anchorX + (placement.left - anchorX) * factor,
        top: targetFeet + (placement.top - feet) * factor,
        width: placement.width * factor,
        height: placement.height * factor,
        // Keep reported body headY anchored to canonical standing referenceHeight so
        // overhead HUD bars/intents and hitboxes never bounce during squats or swings.
        body: {
            headY: targetFeet - referenceHeight,
            feetY: targetFeet,
            source: 'authored',
        },
    };
}

export function projectBodyBounds(body, canvasRect, canvasWidth, canvasHeight)
{
    if (!body)
    {
        return null;
    }
    const headY = canvasRect.top + body.headY * canvasRect.height / canvasHeight;
    const feetY = canvasRect.top + body.feetY * canvasRect.height / canvasHeight;
    return {
        top: headY,
        bottom: feetY,
        headY,
        feetY,
        bodyHeight: feetY - headY,
        left: canvasRect.left,
        right: canvasRect.right,
        source: body.source,
    };
}
