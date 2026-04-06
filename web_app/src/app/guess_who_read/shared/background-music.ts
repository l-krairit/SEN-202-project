const music = new Audio('assets/audio/background-music.mp3');
music.loop = true
music.volume = 0.2;

export const BackgroundMusic = {
    play: () => music.play().catch(() => { }),
    pause: () => music.pause(),
    stop: () => {
        music.pause();
        music.currentTime = 0;
    },
    setVolume: (vol: number) => music.volume = vol
};