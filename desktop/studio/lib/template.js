'use strict';

const PLACEHOLDER = /\{(\w+)\}/g;

// {name} tokens from `values`; a token with no value stays as written.
function Fill(template, values)
{
    return String(template).replace(PLACEHOLDER, (token, name) =>
    {
        return Object.hasOwn(values, name)
            ? String(values[name])
            : token;
    });
}

module.exports = { Fill };
