# Reusable prompt for layered game environments

Copy the prompt below. Replace the bracketed fields and attach the reference painting and any approved component examples. For an AshenSpire batch, keep the game-specific values.

---

Create a reusable layered PNG environment collection for [game and art repository]. The scene must look like the attached reference when assembled. Deliver the actual painted component files, an assembled preview for each scene, a contact sheet, and a machine-readable manifest. Begin with [location, region, map setting, reference image]. Use [approved full sky render] as the example of how complete an isolated component should feel.

## 1. Establish the reference and the location

Inspect the existing background art, map locations, authored presentation profiles, regional lore, and current art library. Check where differently tagged locations share one background. Select scenes that change what it feels like to stand on the map. A wind-scoured pass, a sheltered mine sorting yard, a stone crossing over the sea and a forest haulers’ road each need a distinct surface and silhouette. Use exact game identifiers in the manifest. Describe a newly imagined view of an existing region as a variant.

For a new viewpoint with no matching composition, first paint one complete scene using the regional atlas and location art for identity, palette and scale. Establish that painting as the reference plate, measure its registration landmarks, and attach the same plate to every layer brief. Treat the supplied painting as the composition to reproduce. Keep its camera position, perspective, horizon, proportions, silhouette of the landmarks, distant tower position, light direction, palette and brushwork. Preserve the visible architecture and the proportions of its openings. Choose a few registration landmarks and record them in pixels. For example, record a tower tip, the base of an arch, the point where a parapet meets the road and the break in the clouds admitting sunlight. Keep those points steady whenever the layers are reassembled.

Build a substantial library from the missing locations and the distinct reusable features each one needs. Count unique painted components separately from their placements; reusing one tree several times still produces one tree asset. Work through one location completely before starting the next. Present the individual components first. Use a side-by-side of the source painting and the layered assembly for the composition check.

### Clean, detailed painting

For AshenSpire, use the owner's approved moonlit Starwatch painting as the rendering reference. The art checkout holds its local copy at `art/map-battlefield-drafts/starwatch-clean-components/approved-reference.png` and the individual examples in the adjacent `assets/` directory. Inspect both at native size. Keep the local scene painting as the geometric reference. Use Starwatch to judge how clearly distinct materials are drawn, including in regions with a different palette. The broken rafters remain straight as they cross the roof, individual plants have stems and leaf attachments, and reflected moonlight follows the water. Carry that standard of drawing into each region's own palette, weather and masonry.

Build each surface from its observed forms. Turn broad volumes gradually from light into shadow. Reserve hard edges for breaks, contacts, seams and nearby silhouettes. Let recessed edges, soft vegetation, clouds and distance lose contrast where the light warrants it. Vary the size, direction, spacing and sharpness of the marks with the material and its distance from the viewer.

- **Plants and meadow.** Follow the branching of the plant. Vary stem thickness, leaf shape and attachment, blades, flower heads and seed clusters. Let clumps overlap the unbroken ground plane. Space the marks farther apart on nearby stalks and gather distant growth into quieter masses.
- **Sky and sea.** Draw large cloud bodies with rounded, softly modeled interiors and a mix of dissolving and sharply lit edges. Let waves recede into smaller, flatter bands at the horizon. Break a reflection along the actual wave crests beneath its light source.
- **Stone, wood and metal.** Draw the planes of each stone and the thickness of the mortar joints, arch stones, sills and roof tiles. Give timber a clear grain direction and a discernible join at each support. On equipment or armor present in the source, retain the plate curvature, seams and reflected highlights that describe how it is made.

At 100% zoom, compare crops showing grass or leaves, cloud, water and masonry or metal wherever they occur. A repeated family of jagged, mottled, scalloped, polygonal or scale-like marks across unrelated materials is a defect, even when the individual shapes differ. Repaint the affected source component from observed forms and check the same crop again. Preserve fine botanical and construction detail throughout the repair. Reject blur, detail removal and generic canvas-grain or painterly filters as fixes. If targeted attempts keep repeating the same defect, establish a fresh clean source reference for the affected work, retaining the approved composition and registration, and derive the layers from that clean source. Carry the successful result and its native-size comparison crops into the following scenes.

## 2. Plan the editable stack

Choose the primary props from the features that make the location recognizable. In a town, these might be a gatehouse and a length of repaired wall. At a mountain pass, they might be a ridge, a wind-bent tree and a switchback path. Paint substantial buildings, trees, mountains, paths and walls as independently placeable scenery wherever they define the location. Scale and position those features first. Use small items such as tools, barrels or lanterns as optional accents after the location reads clearly.

List the objects a game artist might move, remove, recolor, reuse or replace. Give each such object or coherent assembly its own layer. Choose roles appropriate to the location. For the bridge example, use this back-to-front order.

1. A complete panorama of painted sky.
2. The entire distant hillside and its tower, including the valley hidden by the bridge.
3. Atmospheric depth in the valley. This layer sits behind the bridge so mist shows through its arches.
4. The bridge structure, including piers, arch openings, masonry edges, parapets and the pavilion where these belong together.
5. The continuous walkable ground or deck. Set the order or overlap of the deck lip and structural footings to match the reference.
6. Each removable foreground prop, with its own contact and cast shadows traveling with it.
7. Any near mist, weather particles or lighting adjustment that belongs in front of the scene.

For a coast, add an uninterrupted independent ocean behind the islands and buildings. Give the islands their own forms with the terrain completed under each removable building. A tower may travel with its hill when those are explicitly one art component. A freestanding signal tower that an artist should be able to move needs its own PNG and a fully painted hill behind it. Use separate files for multiple movable structures. Use this same test for trees, ruins, shrines, carts and furniture.

## 3. Paint each component as if it were the only one present

Generate or restore the entire visible-and-occluded form. Use the reference as a registered edit target. Preserve the reference pixels or their original painted detail wherever a component is visible. Reconstruct the hidden portions in the same perspective and lighting. Give the layers enough genuine painted overlap for planned camera or parallax travel. Transparent padding provides room for placement. Newly painted scenery provides movement coverage.

**Sky.** Paint the complete oversize skyscape edge to edge, including clouds and atmospheric detail in the regions covered by terrain or buildings. Keep the moon, sun, cloud formations and color gradient internally coherent. Use the approved sky image to judge the standalone file at full size. Keep it useful when every foreground layer is switched off. Put any required outer alpha falloff beyond the usable view. Inspect the bottom of the isolated PNG for abrupt rectangular bands, repeated rows or vertical streaks.

**Hills, island and mountains.** Follow the natural skyline with antialiased alpha around rocks, spires, tree tips and crenellations. Paint complete slopes and shorelines behind bridges and structures. Through an open arch, the hill should continue in the same direction on both sides of the pier.

**Ocean.** Paint open water from the far waterline toward the viewer. Reconstruct the water behind each island, boat, pier and bridge. Retain the same horizon and wave perspective throughout. Transparency above the waterline lets any compatible sky show through.

**Bridge and architecture.** Retain chipped stone, strut thickness, window openings, arch profiles, towers and scale from the reference. Make every opening genuinely transparent. Preserve light on the appropriate face and the structure’s own self-shadow. Complete hidden supports to the depth required for removal of adjacent elements. Surrounding hills, fog, sky and floor belong to their own files. Each removable building should reveal plausible scenery when hidden.

**Ground.** Give the floor or road one continuous painted surface. Extend it under props, their shadows and the edges of architecture. Preserve receding texture scale. Use transparent alpha above the natural back edge. Keep the center readable for combatants. For the AshenSpire combat crop, the top of the ground should sit approximately 20% down the viewport, giving the playing surface about 80% of its height. Preserve the original reference framing as an additional camera preset when the reference has a different ground line.

**Movable landmarks.** Give each primary prop a descriptive name, its own editable position and an anchor that makes placement repeatable. Use the building footing, trunk base, ridge baseline or path entrance as appropriate. Paint a complete hill behind a movable building, a continuous surface underneath a movable path, and the scenery visible through gaps in a wall or branches of a tree. Check the default composition with small accents disabled. Then move or hide each landmark and inspect the newly exposed area.

**Props and shadows.** Paint one complete object per transparent PNG. Show the entire silhouette, including feet, handles, branches, ropes and openings. Match camera height and illumination. Preserve soft antialiasing, transparent padding and the reference scale. Place its shadow in the same movable component, or supply an explicitly linked shadow PNG with the same transform. Switching off the prop must remove its shadow and reveal uninterrupted ground.

**Fog, particles and lighting.** Paint fog as a separate field of translucent wisps with soft, irregular edges. Place it at the correct depth, distinguish valley mist from foreground haze, and allow the intensity to reach zero. Keep snow, rain, ash and other weather independently adjustable. Make repeating tiles continuous on all four edges, including translucent pixels where marks cross an edge. Keep regional time and light direction coherent when choosing optional overlays.

## 4. Register, export and demonstrate

Use a shared oversize canvas for scene-wide elements. The visible field is [1672 × 941] pixels. Specify the master dimensions, field rectangle, positive X/Y direction, and allowed pan distances. Reserve real painted scenery on each side for that movement. Choose a master deep enough for both the reference framing and the ground-heavy combat crop. Scale the composition uniformly. Record the safe movement of individual layers separately from camera movement.

Write lossless RGBA PNGs with an actual alpha channel. Set solid material interiors to full opacity and pixels outside a cutout or in a physical opening to zero alpha. Preserve dark recesses, shaded stone and the backs of doorways as painted surfaces wherever the reference shows solid material. Use intermediate alpha for antialiased silhouettes, fog, airborne particles and soft shadows. Place opaque objects over a contrasting ground or sky and check that the scenery shows through only at genuine openings. For standalone props, record native pixel dimensions, visible bounds, local anchor, scene anchor and default position. For scene-wide layers record their top-left position, order, opacity, blend method and whether the layer tiles. Each asset should be usable directly in an image editor. Keep checkerboards, labels and outlines confined to review sheets.

Place each location in its own folder. Include the original-framing preview, the combat-framing preview, a component sheet and placement metadata. Put shared weather and lighting assets in one shared folder. If possible, include an offline viewer opening on isolated components, followed by an assembled view with visibility, position and opacity controls. Let the artist mix compatible skies, water, ground and props from different scenes.

## 5. Copyable briefs

Use one scene brief to establish the reference, followed by a layer brief for each item in its stack. Fill the brackets with observations from the actual painting. Attach the complete composition to every layer brief and attach the most relevant clean component example.

### Scene brief

```text
Paint [location and scene name] for [game]. Use existing region [ID], setting/profile [IDs] and [regional lore and reason this view fills a gap]. Attach [composition painting] and [approved clean-rendering example]. Deliver one complete editable environment package.

Match the source in its original frame. Keep the player-height view, horizon [Y], vanishing point [X,Y], ground orientation, landmark silhouettes and the illuminated faces visible in [anchors and pixel coordinates]. Express this place through [geology or vegetation], [architecture and materials] and [a sign of use or repair grounded in its history]. Match [light direction, atmospheric depth and palette]. Reserve the central fighting area and retain [identifying landmark] in the phone crop.

The major movable pieces are [named buildings, trees, ridges, paths, walls or equivalent local forms]. For each, identify what is hidden behind it and which shadow moves with it. List the sky, water, terrain, structures, ground, props and effects actually present in paint order. Assign a local anchor and a default position to each movable piece. Mark small secondary items and condition overlays as optional where appropriate.

For [two or more pictured materials], preserve [specific botanical, structural or surface details] and model their volumes with distinct edge transitions and mark sizes. Compare those details at 100% with the attached clean reference. Repaint recurring texture defects at the source.

Use a painted overscan master of [width × height]. Record the reference crop and the combat crop. For AshenSpire, the standard combat field is 1672 × 941 with the rear ground boundary near 20% of the field height. Preserve the source composition as its own preset. Supply separate full RGBA PNGs, both assembled previews, a component sheet, the stack manifest and native-size material comparisons. Finish and inspect this package before continuing the collection.
```

### Individual layer brief

```text
Create [named layer and role] for [scene], using [original composition] for registration and [clean standalone example] for rendering. Isolate [complete object, material or field]. Include [occluded surfaces, rear edges, supports, slopes, shore, or continuations] wherever the other scene elements conceal them. Identify the areas that must become transparent, including [arches, branch gaps, above the waterline or ground boundary].

Retain [landmark coordinates, scale, camera and material structure] and light from [direction]. At native size, show [observed detail], the transition from [hard edge] to [soft edge], and the change from [broad modeled plane] to [smaller marks specific to this material]. Follow [constraint such as timber grain, wave direction or leaf attachment]. Match the existing light on the form and include [attached shadow or paired shadow filename].

Deliver [filename] as a lossless RGBA PNG. For a sky, paint the entire standalone sky edge to edge. For water, paint the continuous sea from its natural horizon through the near edge. For terrain, reconstruct the hill or valley behind the structures. For a foreground landmark, paint its complete silhouette with transparent padding. Preserve complete standalone artwork even when the assembled field shows only a narrow portion. If a registered plate and a cropped asset are both supplied, record the transform between them.

Record [native and master dimensions], [local anchor], [master position], [stack position relative to named layers], [default visibility and opacity], [safe movement] and [tiling]. Inspect the isolated PNG over light, dark and checkerboard backgrounds, compare a 100% detail crop with the source, then toggle and move it in the assembly. Verify that the exposed surfaces, silhouette edges, contact points and lighting remain convincing.
```

## 6. Acceptance checklist

- Present the actual isolated PNGs before the assembled scene. Include same-scale, unsharpened 100% crops from the reference and export for several different materials. Check continuous silhouettes, distinct surface treatment and the survival of fine detail.
- Open every PNG alone at 100% on light, dark and checkerboard backgrounds. Look for colored halos, jagged masonry, clipped tips, fake transparency, rectangular bands, repeated pixels and lost translucency.
- Rebuild the scene from the saved PNGs in the documented order using their anchors and opacities. Compare that result with the supplied painting at the recorded landmarks. Inspect every arch and the sky visible through it.
- Hide each component in turn. Remove the bridge to expose complete hills and tower. Remove a building to expose finished land or ocean. Remove fog to reveal clean painted scenery. Remove a prop to reveal the floor without a residual shadow.
- Move the camera in both axes through its declared range. Move the ground and a foreground prop independently. Inspect the seams and newly exposed regions close up.
- Check a 1672 × 941 field and a centered 390 × 844 portrait crop. Confirm a recognizable landmark survives, the ground occupies the requested share, and the middle remains clear enough for combatants.
- Swap compatible skies, terrain and ground. Verify the whole visible field stays covered at the declared offsets. Name any artistic limits to mixing, such as incompatible dominant light directions.
- Show the isolated layers first, then the assembly. Fix visible defects in this package before applying the method to the rest of the batch.
