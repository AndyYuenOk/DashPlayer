const line = 'components/translatable-line/';

module.exports = function adaptSubtitles(c, edit) {
    edit(line + 'translatable-line.tsx', ({ts, imports, one, variable, before, replace}) => {
        imports.push("import { mergeContractions } from '@/custom/player/contractions';");
        before(variable('fontSize').parent.parent, 'const parts = React.useMemo(() => mergeContractions(sentence.struct, text), [sentence.struct, text]);\n');
        replace(one('字幕分词', n => ts.isPropertyAccessExpression(n) && n.getText() === 'sentence.struct'),
            'parts');
    });
    edit(line + 'word-pop.tsx', ({importFrom, call, replace, before}) => {
        before(call('useFloating').arguments[0].properties[0], "placement: 'top', strategy: 'fixed',\n");
        replace(importFrom('@floating-ui/react'),
            "import { FloatingPortal, autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';");
        replace(call('autoPlacement'), "flip({ fallbackPlacements: ['bottom'], padding: 12 })");
    });
};
