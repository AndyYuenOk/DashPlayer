/** 播放器适配按功能分组，文件路径统一相对于播放器目录。 */
module.exports = function playerAdapters(config, edit) {
    const editPlayer = (file, apply) => edit('src/fronted/features/player/' + file, apply);
    require('./player/layout.cjs')(config, editPlayer);
    require('./player/controls.cjs')(config, editPlayer);
    require('./player/subtitles.cjs')(config, editPlayer);
    require('./player/playback.cjs')(config, editPlayer);
};
