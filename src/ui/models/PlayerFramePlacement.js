import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';

const DEFAULT_SIZE = rules.logicalSize;
const DEFAULT_OFFSET = rules.drawOffset;
const STAGE_ROOT = rules.stageRoot;
const [DEFAULT_SIDE] = DEFAULT_SIZE;
const [STAGE_CENTER] = STAGE_ROOT;
const [, ZERO] = DEFAULT_OFFSET;

/**
 * Resolves authored logical geometry without fitting the posed bitmap.
 * @param {object} options Canonical path, known frames, calibration and decoded raster size.
 * @returns {object} Logical frame metadata with an honest aspect-preserving fallback.
 */
export function ResolvePlayerFrame({ path, frames, calibration, nativeSize = [] })
{
    const known = Object.values(frames).find(frame => frame.path === path);
    if (known)
    {
        return known;
    }
    if (calibration?.authoredFrame)
    {
        return { ...calibration.authoredFrame, path };
    }
    const [nativeWidth, nativeHeight] = nativeSize;
    const width = nativeHeight > ZERO ? DEFAULT_SIDE * nativeWidth / nativeHeight : DEFAULT_SIDE;
    return {
        path,
        size: [width, DEFAULT_SIDE],
        drawOffset: [STAGE_CENTER - width * rules.centerFraction, ZERO],
    };
}

/**
 * Measures only the neutral camera reference, never a posed frame's anatomy.
 * @param {object} options Ready frame, calibration and optional authored landmarks.
 * @returns {number} Neutral logical body extent used by viewport presentation.
 */
export function PlayerReferenceBodyHeight({ frame, calibration, landmarks })
{
    const [, logicalHeight] = frame.size || DEFAULT_SIZE;
    const [, floorY] = STAGE_ROOT;
    const [, top] = frame.bounds;
    const extent = landmarks
        ? (landmarks.feetY - landmarks.headY) * logicalHeight / landmarks.height
        : floorY - top;
    return extent * positive(calibration?.scale, rules.preview.identityScale);
}

function positive(value, fallback)
{
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function projectedHead(calibration, draw, logical)
{
    const head = calibration?.head;
    const nativeHeight = head?.nativeSize?.[1];
    if (Number.isFinite(head?.point?.[1]) && nativeHeight > 0)
    {
        return {
            y: draw.top + head.point[1] * draw.height / nativeHeight,
            uncertainty: (head.uncertaintyNativePx || 0) * draw.height / nativeHeight,
            confidence: head.confidence,
        };
    }
    return Number.isFinite(calibration?.headYLogical)
        ? { y: draw.top + calibration.headYLogical * draw.height / logical[1] }
        : null;
}

/**
 * Places one player raster without inferring anatomy from its pose height.
 * @param {object} options Logical frame, calibration, overrides and stage coordinates.
 * @returns {object} Draw rectangle, stable body reference and effective transform receipt.
 */
export function PlacePlayerFrame(options)
{
    const { frame, calibration, rig, group, overrideFrame, referenceBodyHeight } = options;
    const logical = frame.size || DEFAULT_SIZE;
    const suppliedNative = options.nativeSize || frame.rasterSize || logical;
    const native = [
        positive(suppliedNative[0], logical[0]),
        positive(suppliedNative[1], logical[1]),
    ];
    const offset = frame.drawOffset || DEFAULT_OFFSET;
    const floor = options.floor || STAGE_ROOT;
    const movement = options.movement || [0, 0];
    const calibrated = positive(calibration?.scale, 0) > 0
        && calibration?.root?.length === STAGE_ROOT.length
        && calibration.root.every(Number.isFinite);
    const lockIdlePixelScale = Boolean(group?.lockIdlePixelScale ?? rig?.lockIdlePixelScale);
    const authoredScale = positive(frame.placementScale, 1);
    const anatomyScale = lockIdlePixelScale
        ? positive(options.idleCalibrationScale, 1)
        : calibrated
        ? calibration.scale
        : authoredScale;
    const poseScale = positive(group?.poseScale, 1) * positive(overrideFrame?.scale, 1);
    const scale = anatomyScale * poseScale;
    const translation = [
        (rig?.anchorX || 0) + (overrideFrame?.offsetX || 0) + movement[0],
        (rig?.anchorY || 0) + (overrideFrame?.offsetY || 0) + movement[1],
    ];
    const travel = calibrated ? calibration.travel || [0, 0] : [0, 0];
    const root = calibrated
        ? calibration.root
        : [
            (STAGE_ROOT[0] - offset[0]) / authoredScale,
            (STAGE_ROOT[1] - offset[1]) / authoredScale,
        ];
    const rootX = floor[0] + translation[0] + travel[0];
    const rootY = floor[1] + translation[1] + travel[1]
        - (calibrated ? calibration.lift || 0 : 0);
    const draw = {
        left: rootX - root[0] * scale,
        top: rootY - root[1] * scale,
        width: logical[0] * scale,
        height: logical[1] * scale,
    };
    const head = projectedHead(calibration, draw, logical);
    return {
        ...draw,
        head,
        body: {
            headY: rootY - referenceBodyHeight * poseScale,
            feetY: rootY,
            source: calibrated ? rules.status.calibrated : rules.status.uncalibrated,
        },
        receipt: {
            path: frame.path,
            native: [...native],
            logical: [...logical],
            authored: {
                drawOffset: [...offset],
                placementScale: authoredScale,
                stageAnchor: frame.stageAnchor ? [...frame.stageAnchor] : undefined,
                anchor: frame.anchor ? [...frame.anchor] : undefined,
                sourceCrop: frame.sourceCrop ? [...frame.sourceCrop] : undefined,
                bounds: frame.bounds ? [...frame.bounds] : undefined,
                stageBounds: frame.stageBounds ? [...frame.stageBounds] : undefined,
            },
            nativeToLogical: [logical[0] / native[0], logical[1] / native[1]],
            calibration: calibrated ? calibration : null,
            status: calibrated
                ? calibration.status || rules.status.calibrated
                : rules.status.uncalibrated,
            root: [rootX, rootY],
            rootLocal: [...root],
            rootMeaning: calibration?.rootMeaning || rules.rootMeaning,
            authoredLiftProvenance: calibration?.authoredLiftProvenance
                || rules.authoredLiftProvenance,
            floor: [...floor],
            head,
            override: {
                poseScale,
                offset: [translation[0]-movement[0],translation[1]-movement[1]],
                rigOffset: [rig?.anchorX||0,rig?.anchorY||0],
                frameOffset: [overrideFrame?.offsetX||0,overrideFrame?.offsetY||0],
                combinedTranslation: translation,
                lockIdlePixelScale,
                logicalPixelScale: anatomyScale,
                calibrationScaleApplied: calibrated && !lockIdlePixelScale,
                combatScale: positive(rig?.combatScale, 1),
            },
            movement: [...movement],
            draw,
            sourceToStage: [draw.width / native[0], draw.height / native[1]],
        },
    };
}

/**
 * Projects authored painted bounds through the same placement as the body.
 * @param {object} frame Logical painted bounds and frame dimensions.
 * @param {object} placement Effective draw rectangle.
 * @returns {object} Stage-space painted envelope, independent of anatomical scale evidence.
 */
export function PlayerFrameEnvelope(frame, placement)
{
    const logical = frame.size || DEFAULT_SIZE;
    const offset = frame.drawOffset || DEFAULT_OFFSET;
    const bounds = frame.stageBounds
        ? frame.stageBounds.map((coordinate, index) =>
            coordinate - offset[index % STAGE_ROOT.length]
        )
        : frame.bounds || [0, 0, ...logical];
    const [leftBound, topBound, rightBound, bottomBound] = bounds;
    return {
        left: placement.left + leftBound * placement.width / logical[0],
        top: placement.top + topBound * placement.height / logical[1],
        right: placement.left + rightBound * placement.width / logical[0],
        bottom: placement.top + bottomBound * placement.height / logical[1],
    };
}

/**
 * Centers a stable player HUD on its neutral root and keeps its full width visible.
 * @param {object} options Root, HUD and field measurements in the same screen units.
 * @returns {number} Field-relative left edge.
 */
export function PlayerRootHudLeft({ rootX, width, fieldWidth, margin })
{
    const preferred = rootX - width * rules.centerFraction;
    const maximum = fieldWidth - width - margin;
    return maximum >= margin ? Math.max(margin, Math.min(maximum, preferred)) : margin;
}

/**
 * Translates a fresh presentation quad to the effective player root, then converts units once.
 * @param {object} options Immutable polygon, canonical root, effective root and screen-unit scale.
 * @returns {Array<Array<number>>} A translated polygon without modifying its domain cell.
 */
export function PlayerTargetPolygon({ polygon, canonicalRoot, actualRoot, unit })
{
    return polygon.map(point =>
        point.map((coordinate, axis) =>
            (coordinate + actualRoot[axis] - canonicalRoot[axis]) / unit
        )
    );
}
