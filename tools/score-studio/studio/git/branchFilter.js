// Which branch names a typed search keeps: every word of the search appears in the name, in any
// case. No imports of the page, so it runs in tests.
import topbarConfig from '../deployTopbar.json' with { type: 'json' };

const QUERY_BREAK = new RegExp(topbarConfig.branchList.queryBreak);

/** The words of a search, lower case; none for an empty search. */
export function BranchSearchWords(query)
{
    return String(query ?? '')
        .toLowerCase()
        .split(QUERY_BREAK)
        .filter(Boolean);
}

/** True when the branch holds every word of the search; an empty search keeps all. */
export function BranchMatchesSearch(branch, words)
{
    const name = branch.toLowerCase();
    return words.every((word) => name.includes(word));
}

/** The branches a search keeps, in their order. */
export function FilterBranches(branches, query)
{
    const words = BranchSearchWords(query);
    return branches.filter((branch) => BranchMatchesSearch(branch, words));
}
