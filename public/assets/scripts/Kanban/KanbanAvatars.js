// A posição no catálogo corresponde à ordem de leitura da imagem em grade.
const KanbanAvatars = (function () {
    'use strict';

    const options = [
        ['trancas', 'Tranças curtas e camisa ocre'],
        ['oculos', 'Óculos redondos e camisa azul'],
        ['ruivo', 'Cabelo e barba ruivos'],
        ['barba-curta', 'Cabelo raspado e barba curta'],
        ['barba', 'Barba escura e camisa verde'],
        ['bigode', 'Cabelo cacheado e bigode'],
        ['cavanhaque', 'Cabeça raspada e cavanhaque'],
        ['repartido', 'Cabelo liso repartido e jaqueta azul'],
        ['capuz', 'Cabelo ondulado e moletom azul-petróleo']
    ].map(([id, label], index) => ({
        value: `preset:${id}`,
        label,
        position: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`
    }));

    function find(value) {
        return options.find(option => option.value === value);
    }

    return { options, find };
})();
