# Sources

Everything outside this project that Gyre leans on, and what each one was used for.

## Papers, data and measurements

- J. W. Koger and V. C. Hemperly, Oak Ridge Y-12 Plant, [Variables That Affect Mechanical Properties of Uranium-0.75 Titanium Alloys](https://www.osti.gov/servlets/purl/7338020), 1976. Density and strength of uranium.
- E. Rabinowicz, N. P. Suh and F. J. Carignan, MIT, [A Study of High Speed Friction](https://apps.dtic.mil/sti/pdfs/ADA061913.pdf), 1978. How friction drops at high sliding speed.
- H. Chai and B. R. Lawn, edge chipping of brittle materials. The likely paper is [A universal relation for edge chipping from sharp contacts in brittle materials](https://www.nist.gov/node/647566), Acta Materialia 55.
- T. Schwager and T. Pöschel, [Coefficient of restitution and linear dashpot model revisited](https://arxiv.org/abs/cond-mat/0701278), 2007. Damping in a contact.
- DuPont, [Delrin low wear, low friction brochure](https://www.emcoplastics.com/assets/pdf/delrin/Delrin%20Low%20Wear%20Low%20Friction%20Brochure%20Dupont.pdf). Tip wear and friction.
- International Zinc Association, [zinc die casting mechanical properties](https://diecasting.zinc.org/properties/en/alloy_properties/eng_prop_mechanical-properties/).
- Albany Research Center, [Fatigue Properties of Die Cast Zinc Alloys for Automotive Lock Applications](https://www.osti.gov/biblio/903226), 2004. Background on zinc fatigue.

## Hobbyist measurements

- Kamen A, [article on string and winder launchers](https://note.com/kamen_a/n/n1eb17c73db87), 2026. Launch speeds.
- Beyblade Wiki, [Xtreme Stadium](https://beyblade.fandom.com/wiki/Xtreme_Stadium). Dimensions behind the Tournament arena.
- World Beyblade Organization forum: [ridge heights of several stadiums](https://worldbeyblade.org/Thread-The-Tornado-Ridge-height-in-select-stadiums), [stamina and solo spin times](https://worldbeyblade.org/Thread-Track-Testing-Stamina-Solo-Spin-Time) and [more solo spin times](https://worldbeyblade.org/Thread-MFB-Solo-Spin-Time-Thread?page=9).

The Classic and Compact arena sizes also came from fan wikis, but the exact pages weren't recorded.

## Published models the engine uses

- Hertz: elastic contact
- Contensou and Zhuravlev: sliding and spinning friction acting together
- Johnson and Cook: metal strength against impact rate and heat
- Blok and Jaeger: flash temperature where metal rubs
- Archard: wear and metal transfer
- von Kármán, and Daily and Nece: air drag on a spinning disc, in the open and near a wall
- Paris: fatigue crack growth
- Timoshenko: blade vibration

The Drive showcase uses standard methods only: load paths and beam bending for structures, and repeated impulses for contact between solid pieces. It uses no outside code.

## Repositories

Thank you to the people behind these.

| Repository | By | License | Used for |
| --- | --- | --- | --- |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) 0.180 | mrdoob and the three.js authors | MIT | All 3D drawing, loaded as published |
| [gkjohnson/three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) 0.0.23 | Garrett Johnson | MIT | Path-traced photos, loaded as published |
| [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) 0.7.8 | Garrett Johnson | MIT | Needed by the path tracer, loaded as published |
| [owenisas/bx-bench](https://github.com/owenisas/bx-bench) | owenisas | MIT (code) | Published figures from real battles, as a rough check. None of its code or assets are used. Its comparisons draw on footage by THIAGO BEYGEEK |
| [jpt/barlow](https://github.com/jpt/barlow) | Jeremy Tribby | SIL OFL 1.1 | Interface font, through Google Fonts |
| [googlefonts/AntonFont](https://github.com/googlefonts/AntonFont) | Vernon Adams | SIL OFL 1.1 | Lettering in the video |
| [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) | JetBrains | SIL OFL 1.1 | Small text in the video |

Tests and the video were made with [Node.js](https://github.com/nodejs/node), [Playwright](https://github.com/microsoft/playwright), [FFmpeg](https://github.com/FFmpeg/FFmpeg), [OpenCV](https://github.com/opencv/opencv), [cairocffi](https://github.com/Kozea/cairocffi) and [fontTools](https://github.com/fonttools/fonttools). The license text is [PolyForm Noncommercial](https://github.com/polyformproject/polyform-licenses).

## Videos

**Gyre trailer**

- Music: "Fucking It Up" by Sex Mex. The song belongs to its owners and is not covered by this repository's license.

**Komagon vs. Gorigoma**, a monster film parody made with the Drive showcase

| Source | By | License | Used for |
| --- | --- | --- | --- |
| [microsoft/Microsoft-Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Microsoft | MIT | The people and most of their movement |
| [sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE) | Versilian Studios | CC0 | Orchestra samples for the score |
| [VOICEVOX/voicevox_core](https://github.com/VOICEVOX/voicevox_core) | Hiroshiba and the VOICEVOX authors | MIT | Synthetic Japanese speech |
| [VOICEVOX/voicevox_vvm](https://github.com/VOICEVOX/voicevox_vvm) | VOICEVOX | VOICEVOX terms, credit required | The voices, listed below |
| [VOICEVOX/onnxruntime-builder](https://github.com/VOICEVOX/onnxruntime-builder) | VOICEVOX | VOICEVOX terms | Runs the voices |
| [r9y9/open_jtalk](https://github.com/r9y9/open_jtalk) | Nara Institute of Science and Technology and the Open JTalk authors | BSD | Japanese pronunciation dictionary |
| [Google Fonts](https://github.com/google/fonts) | Their designers | SIL OFL 1.1 | Yuji Boku, Dela Gothic One, Reggae One, RocknRoll One, Zen Antique, Bevan, Libre Franklin and Noto Sans CJK |

- Voices: VOICEVOX:青山龍星, VOICEVOX:玄野武宏, VOICEVOX:ちび式じい, VOICEVOX:四国めたん, VOICEVOX:春日部つむぎ, VOICEVOX:九州そら, VOICEVOX:雨晴はう, VOICEVOX:冥鳴ひまり, VOICEVOX:中国うさぎ, VOICEVOX:白上虎太郎, VOICEVOX:中部つるぎ, VOICEVOX:剣崎雌雄, VOICEVOX:雀松朱司, VOICEVOX:麒ヶ島宗麟, VOICEVOX:波音リツ
- Style studied from Toho's [1962 trailer](https://www.youtube.com/watch?v=JREeTkwMtXY). Nothing from it is used. The film is a parody, and it isn't connected with Toho, Takara Tomy or any other rights holder.
- The music and both monsters were made for this film.

Every sound in Gyre itself is computed, with no recordings.
