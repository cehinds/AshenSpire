import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/game-project-modules.json' with { type: 'json' };
import { CreateProjectRegistry } from '../engine/core/projects/registry.js';

const { base, branches, head, rival, titles } = fixture;
const ids = [
    base.id,
    ...branches.map(branch => branch.id),
    head.id,
];
const entry = manifest => ({ manifest: structuredClone(manifest) });
const catalog = (...descriptions) => CreateProjectRegistry(descriptions.map(entry));
const create = (registry, selection = [base.id]) => registry.create(
    fixture.key,
    fixture.name,
    selection,
);
const active = (registry, project) =>
    registry.resolve(project).map(row => row.module.manifest.id);

test(titles.order, () =>
{
    const registry = catalog(
        head,
        ...branches,
        base,
    );
    const project = create(registry, [head.id]);
    assert.deepEqual(project.modules.map(row => row.id), ids);
    project.modules.reverse();
    assert.deepEqual(active(registry, project), ids);
    assert.deepEqual(active(registry, create(registry, [])), []);
    assert.throws(() => create(registry, [base.id, base.id]));
    assert.throws(() => create(registry, [fixture.alien]));
});

test(titles.isolation, () =>
{
    const trusted = entry(base);
    trusted.run = settings => settings.turns;
    const registry = CreateProjectRegistry([trusted]);
    const project = create(registry);
    const [original] = registry.resolve(project);
    assert.equal(original.module, trusted);
    assert.deepEqual(original.settings, fixture.expected);

    const [copy] = registry.catalog();
    copy.commands.pop();
    copy.fields.pop();
    original.settings.effect.frames.pop();
    assert.deepEqual(registry.catalog()[0].commands, base.commands);
    assert.deepEqual(registry.resolve(project)[0].settings, fixture.expected);

    project.modules[0].settings = structuredClone(fixture.overrides);
    const [result] = registry.resolve(project);
    assert.deepEqual(result.settings, fixture.overrides);
    assert.equal(result.module.run(result.settings), fixture.overrides.turns);
    result.settings.effect.frames.push(1);
    assert.deepEqual(project.modules[0].settings, fixture.overrides);
});

test(titles.toggle, () =>
{
    const registry = catalog(base, ...branches);
    const blank = create(registry, []);
    const path = branches[0].id;
    const project = registry.toggle(
        blank,
        path,
        true,
    );
    assert.deepEqual(blank.modules, []);
    project.modules[0].settings = fixture.overrides;
    assert.throws(() => registry.toggle(
        project,
        base.id,
        false,
    ));
    const alone = registry.toggle(
        project,
        path,
        false,
    );
    const disabled = registry.toggle(
        alone,
        base.id,
        false,
    );
    assert.deepEqual(active(registry, disabled), []);
    assert.deepEqual(registry.toggle(
        disabled,
        path,
        true,
    ), project);
    assert.deepEqual(active(registry, alone), [base.id]);
});

test(titles.conflict, () =>
{
    const registry = catalog(
        base,
        rival,
        ...branches,
    );
    const path = branches[0].id;
    const project = create(registry, [rival.id]);
    assert.throws(() => registry.toggle(
        project,
        path,
        true,
    ));
    assert.deepEqual(active(registry, project), [rival.id]);
    assert.throws(() => create(registry, [path, rival.id]));
});

test(titles.catalog, () =>
{
    const [path] = branches;
    const cyclic = { ...base, requires: [{ id: path.id, version: path.version }] };
    assert.throws(() => catalog(base, base));
    assert.throws(() => catalog(base, { ...path, label: fixture.repeat }));
    assert.throws(() => catalog(path));
    assert.throws(() => catalog(cyclic, path));
    assert.throws(() => catalog(path, { ...base, version: fixture.next }));
    assert.throws(() => catalog({ ...base, conflicts: [base.id] }));
    assert.throws(() => catalog({ ...base, requires: [null] }));
    assert.throws(() => catalog({ ...base, version: 0 }));
    assert.throws(() => catalog({ ...base, id: fixture.unsafe[0] }));
});

test(titles.fields, () =>
{
    const [integer, toggle, , choice] = base.fields;
    const invalid = fields => assert.throws(() => catalog({ ...base, fields }));
    invalid([integer, integer]);
    invalid([integer, { ...toggle, label: integer.label }]);
    invalid([{ ...integer, type: fixture.alien }]);
    invalid([{ ...integer, min: integer.max }]);
    invalid([{ ...integer, default: null }]);
    invalid([{ ...toggle, max: 0 }]);
    invalid([{ ...choice, options: [] }]);
    invalid([{ ...choice, options: [...choice.options, choice.options[0]] }]);
});

test(titles.settings, () =>
{
    const registry = catalog(base);
    const project = create(registry);
    for (const [key, bad] of Object.entries(fixture.probes))
    {
        for (const value of bad)
        {
            project.modules[0].settings = { [key]: value };
            const [problem] = registry.issues(project);
            assert.ok(problem.includes(key) && problem.includes(base.id), problem);
            assert.throws(() => registry.resolve(project));
        }
    }
    project.modules[0].settings = { [fixture.invalidField]: true };
    assert.ok(registry.issues(project)[0].includes(fixture.invalidField));
});

test(titles.malformed, () =>
{
    const registry = catalog(base);
    const project = create(registry);
    const [row] = project.modules;
    const bad = candidate =>
    {
        assert.ok(registry.issues(candidate).length);
        assert.throws(() => registry.resolve(candidate));
    };
    bad(null);
    bad({ ...project, version: fixture.manifestFormat });
    bad({ ...project, name: fixture.badName });
    bad({ ...project, modules: [row, row] });
    bad({ ...project, modules: [null] });
    const invalid = patch => bad({ ...project, modules: [{ ...row, ...patch }] });
    invalid({ id: fixture.alien });
    invalid({ version: fixture.last });
    invalid({ enabled: 1 });
    invalid({ settings: [] });
    for (const key of fixture.unsafe)
    {
        invalid({ settings: { effect: [{ [key]: true }] } });
    }
    const cycle = {};
    cycle.self = cycle;
    for (const effect of [
        cycle,
        new Date(),
        () => 0,
        Infinity,
        NaN,
        undefined,
    ])
    {
        invalid({ settings: { effect } });
    }
});

function oldProject()
{
    const registry = catalog(base);
    const project = create(registry);
    project.modules[0].settings = structuredClone(fixture.old);
    project.modules[0].enabled = false;
    return project;
}

function upgradeRegistry(migrations)
{
    return CreateProjectRegistry([{
        manifest: { ...base, version: fixture.last },
        migrations,
    }]);
}

test(titles.upgrade, () =>
{
    const registry = upgradeRegistry({
        [fixture.version]: settings => ({ turns: settings.ticks }),
        [fixture.next]: settings => ({ turns: settings.turns + 1 }),
    });
    const project = oldProject();
    assert.throws(() => registry.resolve(project));
    const next = registry.upgrade(project);
    assert.deepEqual(project, oldProject());
    assert.equal(next.modules[0].enabled, false);
    assert.equal(next.modules[0].version, fixture.last);
    assert.deepEqual(next.modules[0].settings, { turns: fixture.old.ticks + 1 });
    assert.deepEqual(registry.upgrade(next), next);
});

test(titles.atomic, () =>
{
    const project = oldProject();
    const first = settings =>
    {
        settings.ticks++;
        return settings;
    };
    const invalid = migrate =>
    {
        const registry = upgradeRegistry({
            [fixture.version]: first,
            [fixture.next]: migrate,
        });
        assert.throws(() => registry.upgrade(project));
        assert.deepEqual(project, oldProject());
    };
    invalid(undefined);
    invalid(() => null);
    invalid(() => ({ turns: -1 }));
    invalid(() => ({ [fixture.unsafe[0]]: true }));
    project.modules[0].version = fixture.last;
    assert.throws(() => catalog(base).upgrade(project));
});
