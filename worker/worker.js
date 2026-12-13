// ============================================================
// VCR STORY 非公式配信状況サイト用 Worker「vcr-status」
// （haige-status をコピーして VCR 用に改変）
//
// 役割: Twitch と YouTube の公開APIで参加者の配信状況を確認し JSON で返す。
// 必要な鍵（コードには書かない。Cloudflare Secrets）:
//   TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET / YOUTUBE_API_KEY
// 判定: 両方で配信中なら Twitch 優先。
// 参加者の追加: 下の PLAYERS 配列に1行足すだけ。
// ============================================================

const ALLOWED_ORIGIN = "https://ichibuno.github.io";
const CACHE_TTL_SECONDS = 180; // 3分キャッシュ

// YouTube確認の間引き（クォータ節約）
// 全員、30分に1回のまとめ確認のときだけ確認する。Twitchで配信中の人は確認しない。
// 確認間隔の間は、前回結果（配信中なら開始時刻から終了判定せず古い可能性あり）を使う → 下の ytLastResults 参照
const YT_FULL_SWEEP_INTERVAL_MS = 30 * 60 * 1000;

// ------------------------------------------------------------
// 対象データ（名前／Twitchログイン／YouTube／所属）
// YouTube はチャンネルIDが分かる人は id、ハンドルのみは handle。
// 元データ: タスクボード vcr-players-merged.json（176件）を同一人物で統合した162人。
// 参加者が増えたらここへ1行追加する。
// ------------------------------------------------------------
const PLAYERS = [
  { name: "神成きゅぴ", twitch: "kaminariqpi", youtube: { id: "UCMp55EbT_ZlqiMS3lCj01BQ" }, agency: "ぶいすぽっ！" },
  { name: "ぷりっつ", twitch: null, youtube: { id: "UC_LS7mBxC0zL9Ot0gaU26Lw" }, agency: null },
  { name: "ちぐさくん", twitch: null, youtube: { id: "UC2j1I4dzlC5M7EkFiDmv88g" }, agency: null },
  { name: "紫宮るな", twitch: "shinomiya_runa", youtube: { id: "UCD5W21JqNMv_tV9nfjvF9sw" }, agency: "ぶいすぽっ！" },
  { name: "藍沢エマ", twitch: "emtsmaru", youtube: { id: "UCPkKpOHxEDcwmUAnRpIu-Ng" }, agency: "ぶいすぽっ！" },
  { name: "Kamito", twitch: "kamito_jp", youtube: { id: "-kamitochannel-2486" }, agency: null },
  { name: "莉犬くん", twitch: null, youtube: { id: "UCpcGAVuBSJEFs48MBxhf9eg" }, agency: "STPR" },
  { name: "銀城サイネ", twitch: "saineginjo", youtube: { id: "UC2xXx1m1jeL0W84_0jTg-Yw" }, agency: "ぶいすぽっ！" },
  { name: "橘ひなの", twitch: "hinanotachiba7", youtube: { id: "hinanotachiba7" }, agency: "ぶいすぽっ！" },
  { name: "夕霧レイ", twitch: null, youtube: { id: "UCqfXdQpIDb6nuTU_ZXd1NnA" }, agency: null },
  { name: "BobSappAim", twitch: "bobsappaim0304", youtube: { id: "UCrAq8h6Q3xGxzUC-84YD9PQ" }, agency: null },
  { name: "花芽なずな", twitch: "nazunakaga", youtube: { id: "UCiMG6VdScBabPhJ1ZtaVmbw" }, agency: "ぶいすぽっ！" },
  { name: "まぜ太", twitch: null, youtube: { id: "UCnXvbSMrmWH9Izx_7fKA7fg" }, agency: null },
  { name: "鹿乃", twitch: "kanotic_", youtube: { id: "UCfuz6xYbYFGsWWBi3SpJI1w" }, agency: null },
  { name: "日ノ隈らん", twitch: "ran_hinokuma", youtube: { id: "UCRvpMpzAXBRKJQuk-8-Sdvg" }, agency: null },
  { name: "赤彩みあ", twitch: null, youtube: { id: "UCeTb2MQrm8UBChlecw7pQOA" }, agency: "すずみあ" },
  { name: "千燈ゆうひ", twitch: "sendo_yuuhi", youtube: { id: "UCuDY3ibSP2MFRgf7eo3cojg" }, agency: "ぶいすぽっ！" },
  { name: "リモーネ先生", twitch: "limone_teacher", youtube: { id: "UCwoOrWNuDq3s98cWw-xz3Dg" }, agency: null },
  { name: "おなつのにびたし", twitch: "o72nonibitashi", youtube: { id: "UCasKmptouCrwWLl8SlQU2tQ" }, agency: null },
  { name: "鬼ヶ谷テン", twitch: null, youtube: { id: "UCv3EicDtxObcZZmnFcHvNnw" }, agency: "Neo-Porte" },
  { name: "甘狼このみ", twitch: null, youtube: { id: "UCbntVBSebvO5zT3cQYIxbWQ" }, agency: null },
  { name: "からつけあっきぃ", twitch: null, youtube: { id: "UCtBWXrQqfd5EaVbhezbxopg" }, agency: null },
  { name: "あまるアマル", twitch: "amal_3rd", youtube: { id: "UCNLYbmPRdPAOrdINcrjzzGw" }, agency: null },
  { name: "虹深°ぬふ", twitch: null, youtube: { id: "UCj63OWl-HQ-I6ORzUWF1EDg" }, agency: "ミリプロ" },
  { name: "あっと", twitch: "attokun_", youtube: { id: "UChq4YZC0_DzK1-s3ldaj1fw" }, agency: null },
  { name: "ばぁう", twitch: "vau0307", youtube: { id: "UCcXLn5VrLd5EbXJ-Z1E8xCQ" }, agency: null },
  { name: "ころん", twitch: "colon56n_stpr", youtube: { id: "UCJtMfSSPKuW22GXfkaN7DOA" }, agency: "STPR" },
  { name: "宙星ぱる", twitch: "soraposhich", youtube: { id: "UC6S6p4Begm-PvFcfirgSfaA" }, agency: null },
  { name: "そあら", twitch: null, youtube: { id: "UCjvocy4t5TaktsRDbMuHzqA" }, agency: null },
  { name: "ゆらぎゆら", twitch: null, youtube: { id: "UCjKPgy9YPt16z8AFMi-TLeA" }, agency: null },
  { name: "コンプサウルス", twitch: null, youtube: { id: "UCkYQc5CYxYyyMrn0i-uQyXw" }, agency: "ゆにれいど!" },
  { name: "ぺいんと", twitch: "peintooon", youtube: { id: "UC_qzqv92T-tY9wMnLndGYSQ" }, agency: "日常組" },
  { name: "塚原大地", twitch: "big_tsukahara", youtube: { id: "UC9HYkiQZ1_b3J_F8gc12eaA" }, agency: null },
  { name: "赤髪のとも", twitch: null, youtube: { id: "UCEIMvzf3R9d3_2A3IAajvHg" }, agency: "ガジェット通信" },
  { name: "天開司", twitch: "tenkaitsukasa", youtube: { id: "UCZYyhgoV314CM14zBD6vd4A" }, agency: null },
  { name: "千凛あゆむ", twitch: "senriayumu_2434", youtube: { id: "UC5Qv2tPOI38OcnqOdUKkn7Q" }, agency: null },
  { name: "折咲もしゅ", twitch: "moshu_orisaki", youtube: { id: "moshu.o" }, agency: "REJECT" },
  { name: "どぬく🍑", twitch: null, youtube: { id: "UC96WCBstZCHkY5Y-f0yXb_Q" }, agency: null },
  { name: "夕刻ロベル", twitch: null, youtube: { id: "UCANDOlYTJT7N5jlRC3zfzVA" }, agency: null },
  { name: "玉餅かずよ", twitch: "tamamochi_kazuyo", youtube: { id: "UCCPzd0N-lCyQp1Il_U8kTSw" }, agency: "REJECT" },
  { name: "渋谷ハル", twitch: "shibuyahal", youtube: { id: "UChLfthKoUV502J7gU9STArg" }, agency: "Neo-Porte" },
  { name: "まひろまる。", twitch: null, youtube: { id: "mahiromaru_2525" }, agency: null },
  { name: "えでん", twitch: "x_eden07", youtube: { id: "UCwE9aEtbOxKafl8FXolgd8g" }, agency: "にじさんじ" },
  { name: "春雨麗女", twitch: null, youtube: { id: "UCmiYJycZXBGc4s_zjIRUHhQ" }, agency: "あおぎり高校" },
  { name: "ギルくん", twitch: "guilty1223", youtube: { id: "UCw_5JxFEeih3-pEzcE86dRQ" }, agency: null },
  { name: "アバン・ギャルド", twitch: null, youtube: { id: "UCHmYOJpLlJIBQykOFSiJkwg" }, agency: null },
  { name: "夜十神封魔", twitch: null, youtube: { id: "UCc88OV45ICgHbn3ZqLLb52w" }, agency: null },
  { name: "あきピヨ", twitch: "chickenpiyo", youtube: { id: "UCMiu1L_ndnVSan-VwyEpvXg" }, agency: null },
  { name: "斎木こまり", twitch: "saikikomari", youtube: { id: "UCJtDr_tuvwv-lfN4Gejd5hQ" }, agency: null },
  { name: "山黒音玄", twitch: null, youtube: { id: "UCs-lYkwb-NYKE9_ssTRDK3Q" }, agency: "あおぎり高校" },
  { name: "望月ほぐの", twitch: null, youtube: { id: "UCJWTT5HZQbrkP1NUBwwVEbQ" }, agency: "ゆにれいど!" },
  { name: "鷹宮リオン", twitch: "takamiyarion", youtube: { id: "UCV5ZZlLjk5MKGg3L0n0vbzw" }, agency: "にじさんじ" },
  { name: "英リサ", twitch: "lisahanabusa", youtube: { id: "UCurEA8YoqFwimJcAuSHU0MQ" }, agency: "ぶいすぽっ！" },
  { name: "アステル・レダ", twitch: null, youtube: { id: "AstelLeda" }, agency: null },
  { name: "はりま", twitch: null, youtube: { id: "UCbkg-67XHz7ZckfCxBJn3-w" }, agency: null },
  { name: "ハユン", twitch: "hayun2434", youtube: { id: "UCrhhJPNsOqzNIkUfTABoSpg" }, agency: "にじさんじ" },
  { name: "Mainy", twitch: null, youtube: { id: "UCquWPl-R7owgJO6_zcL9fHA" }, agency: null },
  { name: "瀬尾カザリ", twitch: "ceokazari", youtube: { id: "UCNGMMdEgYIUR6rC44v9aZ8w" }, agency: "Neo-Porte" },
  { name: "石狩あかり", twitch: null, youtube: { id: "UC7wZb5INldbGweowOhBIs8Q" }, agency: "あおぎり高校" },
  { name: "日裏クロ", twitch: "hiurakuro", youtube: { id: "UCElYE3bfzjjmJ9xwjvro9Yw" }, agency: "Neo-Porte" },
  { name: "うたい歌衣メイカ", twitch: "utaimeika", youtube: { id: "UC7-N7MvN5muVIHqyQx9LFbA" }, agency: null },
  { name: "かんせる", twitch: "kanseru_tyan", youtube: { id: "UCkWo6K-m2swV2Cva8ckPnAw" }, agency: null },
  { name: "CR_VanilLa", twitch: "cr_vanilla", youtube: { id: "UCWueV72q02od55xENhVrI8g" }, agency: "Crazy Raccoon" },
  { name: "Alpha Azur", twitch: "alphaazur", youtube: { id: "UCdlxcNp-rmCrIfZwORXr0Og" }, agency: null },
  { name: "BatsuBatsu", twitch: "batsubatsu", youtube: { id: "BatsuBatsuJP" }, agency: null },
  { name: "Civ:A", twitch: "tw_civa", youtube: { id: "UCiUN3mkcZX4gSf74fhwEj5g" }, agency: "TIE" },
  { name: "Day1", twitch: "day1lol", youtube: null, agency: null },
  { name: "Eugeo", twitch: "eugeoja", youtube: { id: "UCmZKJG2_Q72_PrvvgJF-sSA" }, agency: null },
  { name: "KAWAII_CLUB_0809", twitch: "kawaii_club_0809", youtube: null, agency: "つばさレコーズ" },
  { name: "Kanae Channel", twitch: "kanae_2434", youtube: { id: "UCspv01oxUFf_MTSipURRhkA" }, agency: "にじさんじ" },
  { name: "KugaLeo_Q", twitch: "kugaleo_q", youtube: { id: "UCmpEFsiD67ZOjn2CCJoo1mw" }, agency: null },
  { name: "Mei Ch. 薬師寺メイ", twitch: null, youtube: { id: "UCNq37pVHPznImaa2KcBGI_A" }, agency: null },
  { name: "Nema Ch. 映刻ネマ", twitch: null, youtube: { id: "UCSNJ2VOS5KDdxBoOSefWRsQ" }, agency: null },
  { name: "Pepper", twitch: "ow_pepper", youtube: { id: "UCxAn7ZoBTYe140_GTFCPnqQ" }, agency: "QT DIG∞" },
  { name: "Recap", twitch: "recaplol1", youtube: { id: "UCvmJXQEYV7Z1cBsWqGdW5IQ" }, agency: null },
  { name: "SHAKAch", twitch: "fps_shaka", youtube: { id: "UCjg5-lUiUzdmzzBRY9Xqrhw" }, agency: null },
  { name: "Syusetu kohaku/秋雪こはく", twitch: "syusetu_kohaku", youtube: { id: "UCQLyq7TDKHlmp2Ufd5Z2qMw" }, agency: null },
  { name: "Uruca ch /うるか", twitch: "ow_uruca", youtube: { id: "UChrTMfNcD1eN2ENGWBD7lUQ" }, agency: "Crazy Raccoon" },
  { name: "Usya", twitch: "usya", youtube: null, agency: null },
  { name: "Uyu Ch. 羽継烏有 - UPROAR!! -", twitch: null, youtube: { id: "UCgRqGV1gBf2Esxh0Tz1vxzw" }, agency: "ホロスターズ" },
  { name: "Yuhi", twitch: "yuhilolz", youtube: { id: "UCQaTIu9wSWeEy4rLnLzZdYA" }, agency: null },
  { name: "ajak0n", twitch: "ajak0n", youtube: { id: "UC9ADxg3ktj9TF_pk2z7LEtg" }, agency: "RIDDLE" },
  { name: "axelsyrios", twitch: "axelsyrios", youtube: { id: "UC2hx0xVkMoHGWijwr_lA01w" }, agency: "ホロスターズ" },
  { name: "dexyuku", twitch: "dexyuku", youtube: null, agency: null },
  { name: "dtto.", twitch: "dttodot", youtube: { id: "UCWNVjAzZmYUni8YBXYiy01w" }, agency: "REJECT" },
  { name: "hetel ch /へてる", twitch: "heteeel", youtube: { id: "UC6mS7KRNUng-bTnArjnntKQ" }, agency: null },
  { name: "marunnn", twitch: "marunnn_", youtube: { id: "UC0gRGPpsGayllgHlESwl_vw" }, agency: "NORTHEPTION" },
  { name: "nniru", twitch: "nniru", youtube: { id: "UC3UvC3byXL0o-daNS54m1Xg" }, agency: null },
  { name: "rainbrain", twitch: "rainbrain", youtube: { id: "UClE0LRvL2uD4lgne7VAX22w" }, agency: null },
  { name: "rpr", twitch: "rprx", youtube: { id: "UCcMCZ0PPqw-L9rU9LWhOazA" }, agency: "KINOTROPE" },
  { name: "sasatikk", twitch: "sasatikk", youtube: null, agency: null },
  { name: "stylishnoob4", twitch: "stylishnoob4", youtube: { id: "UC2j4lymo8Ce_1RXMeo4afcQ" }, agency: null },
  { name: "あかめいん", twitch: "akameingame", youtube: { id: "UCENixCNx4v78m-0e1WseRrg" }, agency: null },
  { name: "ありけん", twitch: "arikendebu", youtube: { id: "UC3NHhO0wBaZ5OVxaabcDKrw" }, agency: "RIDDLE" },
  { name: "あれる", twitch: "alelu", youtube: { id: "aleluCH" }, agency: "FENNEL" },
  { name: "いといとい", twitch: "itoitoi_q", youtube: { id: "UCZrYHIPsKhYAXqOls2kQQNQ" }, agency: "Neo-Porte" },
  { name: "えとぽと", twitch: "etopot0", youtube: { id: "UCnkcSSZaJR65oidklgCbr_Q" }, agency: null },
  { name: "おおはらMEN", twitch: null, youtube: { id: "UCJk7u2v3Ib7M0e-k8TWPx5Q" }, agency: "ドズル社" },
  { name: "おさでい", twitch: null, youtube: { id: "UCcYUsB6q1UGM8wCD7R1-eJg" }, agency: "STPR" },
  { name: "梟雄しろや", twitch: "kyoyu_shiroya", youtube: { id: "UCDwPMymmju4GZV7kZcL2vIQ" }, agency: "のりプロ" },
  { name: "切嘛", twitch: "kiruma_ch", youtube: { id: "UCKBt1UvTHNmpVUDIrNZKWeQ" }, agency: null },
  { name: "けっつん", twitch: "kettuncyukyuhei", youtube: { id: "UCrFvxZKw4X6oCFDt1j-NqPQ" }, agency: null },
  { name: "けんき", twitch: "kenki521", youtube: { id: "UCNicQVuAQJYlCQKEw1TKn1A" }, agency: null },
  { name: "けんつめし", twitch: "kentsumeshi_heyoo", youtube: { id: "UCuWd8brzerR9XQr7RgFgpyQ" }, agency: "FENNEL" },
  { name: "ごっちゃん@マイキー", twitch: "gocchanmikey", youtube: { id: "UCgFKdFutAhwsWSoeZ6zXJrg" }, agency: "Crazy Raccoon" },
  { name: "しろまんた", twitch: "shiro_manta", youtube: { id: "UCPE72cynBwk4Ua_qYOKR9TQ" }, agency: null },
  { name: "たかやスペシャル", twitch: "takayaspecial", youtube: { id: "UCe7SMZorzWzJ_0OobFxHSig" }, agency: null },
  { name: "たちばな", twitch: null, youtube: { id: "UCsT-WT6QgNhda-Q9DAkeYOA" }, agency: "STPR" },
  { name: "だいきり", twitch: null, youtube: { id: "UCFiXJX4xRhM-4ZNojxTq8aQ" }, agency: "STPR" },
  { name: "とおこ", twitch: "urs_toko", youtube: { id: "UCg8-ZOExFxonnHTaK9aYznQ" }, agency: "REJECT" },
  { name: "とっぴー", twitch: "crtopioxd", youtube: { id: "UCzwae-c-aWb3gTPPSKBgb4Q" }, agency: "Crazy Raccoon" },
  { name: "ととみっくす", twitch: "tototmix", youtube: { id: "UC52ttjjmf79U4YCcsnpf09A" }, agency: "Crazy Raccoon" },
  { name: "のあですです", twitch: "maaumu", youtube: { id: "UCadU7CHDiaTD-YJTsFx-MvQ" }, agency: null },
  { name: "まいたけ", twitch: "kinotake00", youtube: { id: "UCgIHvyZWE6Ny7pfRpya86Yw" }, agency: "ちょこらび" },
  { name: "トントン", twitch: "tonton_mzyb", youtube: { id: "UC5a_yLHIlZDhemXTN1vKraQ" }, agency: null },
  { name: "まるたけ", twitch: "marutake_a", youtube: { id: "UCXCiZJy_uJkrARg7nxkvyrQ" }, agency: "RIDDLE" },
  { name: "ゆふな", twitch: "yufuna", youtube: { id: "YufuNachannel" }, agency: "RELATION X" },
  { name: "ろぜっくぴん", twitch: "rosecpin9", youtube: { id: "UCWIuRhTlxLn9x1L7nMLZxVw" }, agency: "REJECT" },
  { name: "わきを", twitch: "wakiwaki612", youtube: { id: "UCqMr7Nl9bqZOTaLAvcItD_w" }, agency: null },
  { name: "アベレージ", twitch: "average_virtual", youtube: { id: "UC6B5ARoyTKS5S3-mz2WzYig" }, agency: null },
  { name: "イブラヒム", twitch: "ibrahimtv_2434", youtube: { id: "UCmZ1Rbthn-6Jm_qOGjYsh5A" }, agency: "にじさんじ" },
  { name: "エクスアルビオ", twitch: "exalbio_2434", youtube: { id: "UCIytNcoz4pWzXfLda0DoULQ" }, agency: "にじさんじ" },
  { name: "ハセシン", twitch: null, youtube: { id: "UCSF2vv7HFeQHrv1DinGLBLw" }, agency: "UUUM" },
  { name: "ボドカ", twitch: "vodkavdk", youtube: { id: "UCIYaPLvP0y2LbSYk7QbRSmQ" }, agency: "RIDDLE" },
  { name: "マフィア梶田と中村悠一の「わしゃがなTV」", twitch: null, youtube: { id: "UC3eYAvjCVwNHgkaGbXX3sig" }, agency: null },
  { name: "ミラン・ケストレル", twitch: null, youtube: { id: "UCFtyinR2ZdvKK_Xgy07qXUg" }, agency: "にじさんじ" },
  { name: "メーメントヴァニタス", twitch: null, youtube: { id: "UCE4W22kKQQVdrA2KTiyZ_cA" }, agency: null },
  { name: "リグゼ", twitch: "rigze0925", youtube: { id: "UCMy0TMPtsFW4gbnQrfQ76Tw" }, agency: null },
  { name: "レグルシュライオンハート", twitch: "reglushlionheart", youtube: { id: "UCuycJ_IsA5ESbTYhe05ozqQ" }, agency: "のりプロ" },
  { name: "ローレン・イロアス", twitch: "lauren_iroas2434", youtube: { id: "UCgmFrRcyH7d1zR9sIVQhFow" }, agency: "にじさんじ" },
  { name: "九里詠太", twitch: "eita_2434", youtube: { id: "UCzcuYIyP-1YcXC96t9J5yWQ" }, agency: null },
  { name: "二十日ネル", twitch: "hatsukaneru", youtube: { id: "UChS8E6_q2Ew6QV2M3yEa8xw" }, agency: null },
  { name: "光葉エニ", twitch: null, youtube: { id: "Mitsuba_Eni" }, agency: null },
  { name: "夜乃くろむ", twitch: "kuromuyano", youtube: { id: "UCX4WL24YEOUYd7qDsFSLDOw" }, agency: "ぶいすぽっ！" },
  { name: "天月", twitch: "cr_amatsuki", youtube: { id: "UCY_10f4ef0e1T2skAbHBQTg" }, agency: "Crazy Raccoon" },
  { name: "天鬼ぷるる", twitch: "amakipururu", youtube: { id: "AmakiPururu" }, agency: "REJECT" },
  { name: "奏手イヅル", twitch: null, youtube: { id: "UCZgOv3YDEs-ZnZWDYVwJdmA" }, agency: "ホロスターズ" },
  { name: "如月れん", twitch: "ren_kisaragi__", youtube: { id: "UCGWa1dMU_sDCaRQjdabsVgg" }, agency: "ぶいすぽっ！" },
  { name: "家入ポポ", twitch: null, youtube: { id: "Popo_Ieiri" }, agency: null },
  { name: "寧々丸", twitch: "nenemaru220", youtube: { id: "UCx9yRTjbPuS1ZA1Hxdsxj4A" }, agency: "父ノ背中" },
  { name: "巫神こん", twitch: "mikami_kon", youtube: { id: "UC6QdZ2aWHZ4M1eJD3GGoVjQ" }, agency: null },
  { name: "平岩康佑", twitch: null, youtube: { id: "UCWRv0opKmUbsNmcjwRtfC0w" }, agency: null },
  { name: "心白てと", twitch: null, youtube: { id: "UCEtUOMEAuAMz8dor89rt2RA" }, agency: "Neo-Porte" },
  { name: "日向まる", twitch: null, youtube: { id: "UChfW-zJZsd2_UXPkCy68W0Q" }, agency: null },
  { name: "月島ごう", twitch: "gotsukishima", youtube: { id: "UC9xwI3wjGVEkE6f_VD5_Xqg" }, agency: "DeToNator" },
  { name: "柊ツルギ", twitch: "hiiragitsurugi", youtube: { id: "UCWnQDjlXTLDyYowc3LaHyJQ" }, agency: "Neo-Porte" },
  { name: "柚原いづみ", twitch: "izumi_yunohara", youtube: { id: "UCW8WKciBixmaqaGqrlTITRQ" }, agency: "ななしいんく" },
  { name: "甘音あむ", twitch: null, youtube: { id: "UC6FprWVXuULaY9mZOcqTe4A" }, agency: "Neo-Porte" },
  { name: "白波らむね", twitch: "ramuneshiranami", youtube: { id: "UC61OwuYOVuKkpKnid-43Twg" }, agency: "ぶいすぽっ！" },
  { name: "稲荷いろは", twitch: "inariiroha_", youtube: { id: "UCWIPfdcux1WxuX5yZLPJDww" }, agency: "のりプロ" },
  { name: "綾見ユラ", twitch: null, youtube: { id: "UCB-aip0wsqKQPcrLW1BBJaw" }, agency: "YUMENOS" },
  { name: "葛葉", twitch: null, youtube: { id: "UCSFCh5NL4qXrAy9u-u2lX3g" }, agency: "にじさんじ" },
  { name: "蛇足", twitch: "dasoku_aniki", youtube: { id: "UCdaR5dKsHWu8mQtznhDj7uw" }, agency: "UUUM" },
  { name: "蝶屋はなび", twitch: "choyahanabi", youtube: { id: "UCL9hJsdk9eQa0IlWbFB2oRg" }, agency: "ぶいすぽっ！" },
  { name: "那和ツムグ", twitch: null, youtube: { id: "UCRY2TC7xV6N_q9Fsx4Mp2Pw" }, agency: "YUMENOS" },
  { name: "金豚きょー", twitch: "gpbadkyo", youtube: { id: "UC0aJFUDskecw_9vrIZuQxvw" }, agency: null },
  { name: "鈴木ノリアキ", twitch: "suzukinoriaki", youtube: { id: "UC5z1TSPQsDeAWiA8AksvK3A" }, agency: "ZETA DIVISION" },
  { name: "飛良ひかり", twitch: "hikari_hira", youtube: { id: "UCFsWaTQ7kT76jNNGeGIKNSA" }, agency: "ななしいんく" },
  { name: "鬱先生", twitch: "utu_twich", youtube: null, agency: "まじめにヤバシティ" },
  { name: "魔界ノりりむ", twitch: "makaino_ririmu", youtube: { id: "UC9EjSJ8pvxtvPdxLOElv73w" }, agency: "にじさんじ" },
  { name: "黒炭酸", twitch: "kurotansan", youtube: { id: "UCXEo7JprZQGCPkezcZylHlQ" }, agency: null },
  { name: "鹿乃まほろ", twitch: null, youtube: { id: "UCShXNLMXCfstmWKH_q86B8w" }, agency: null },
];

// ------------------------------------------------------------
// メモリ内の一時保存（Workerが再起動すると消える。永続化はしない）
// ------------------------------------------------------------
let memoryCache = null;          // { expiresAt, body } 2分キャッシュの予備
let twitchToken = null;          // { value, expiresAt }
let ytChannelIdCache = new Map();  // handle -> channel id
let ytUploadsCache = new Map();    // channel id -> uploads playlist id
let ytLastResults = new Map();     // name -> YouTube側の最新結果
let ytLastFullSweepAt = 0;         // 最後にYouTubeまとめ確認をした時刻
let ytLastError = null;            // 最後にYouTube確認が失敗したときのエラー内容（診断用）
let twitchLastGood = null;         // { map, at } 最後に成功したTwitch確認結果
let lastGoodBody = null;           // 最後に正常に作れた応答全体

export default {
  async fetch(request, env, ctx) {
    // CORS プリフライト
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method !== "GET") {
      return jsonResponse({ error: "GET only" }, 405);
    }

    const url = new URL(request.url);
    const skipCache = url.searchParams.has("nocache"); // 動作確認用

    // 1) Cache API のキャッシュがあればそれを返す
    const cacheKey = new Request("https://status-cache.internal/v1");
    if (!skipCache) {
      try {
        const hit = await caches.default.match(cacheKey);
        if (hit) return withCors(hit);
      } catch (e) { /* キャッシュが使えない環境では無視して続行 */ }
      if (memoryCache && memoryCache.expiresAt > Date.now()) {
        return jsonResponse(memoryCache.body, 200);
      }
    }

    // 2) 実際に確認する
    const { data, degraded } = await buildStatus(env);

    // Twitch確認に失敗した回は、前回の正常な応答を返す（全員オフラインの誤表示防止）
    if (degraded && lastGoodBody) {
      return jsonResponse(lastGoodBody, 200);
    }
    if (degraded) {
      // 正常な応答がまだ無い場合は今回の結果を返すが、キャッシュには入れない
      return jsonResponse(data, 200);
    }
    lastGoodBody = data;
    const body = JSON.stringify(data);

    memoryCache = { expiresAt: Date.now() + CACHE_TTL_SECONDS * 1000, body: data };

    const response = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`,
        ...corsHeaders(),
      },
    });
    // 3) Cache API にも保存（次回から2分間はこれが返る）
    try {
      ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
    } catch (e) { /* 無視 */ }
    return response;
  },
};

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function withCors(response) {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries(corsHeaders())) r.headers.set(k, v);
  return r;
}

function jsonResponse(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(),
    },
  });
}

// ------------------------------------------------------------
// 本体：全員の状態を組み立てる
// ------------------------------------------------------------
async function buildStatus(env) {
  const checkedAt = new Date().toISOString();

  // Twitch は全員まとめて1リクエストで確認（無料・クォータなし）
  // 失敗したときは空にせず、10分以内の前回成功結果を使う（誤って全員オフラインにしない）
  let twitchMap;
  let twitchFailed = false;
  try {
    twitchMap = await fetchTwitchStreams(env);
    twitchLastGood = { map: twitchMap, at: Date.now() };
  } catch (e) {
    twitchFailed = true;
    twitchMap =
      twitchLastGood && Date.now() - twitchLastGood.at < 10 * 60 * 1000
        ? twitchLastGood.map
        : new Map();
  }

  // YouTube の確認対象を決める
  // 30分に1回のまとめ確認のときだけ、Twitchで配信中でない人のYouTubeを確認する
  const now = Date.now();
  const doFullSweep = now - ytLastFullSweepAt >= YT_FULL_SWEEP_INTERVAL_MS;
  const ytTargets = !doFullSweep ? [] : PLAYERS.filter((p) => {
    if (!p.youtube) return false;
    const tw = p.twitch ? twitchMap.get(p.twitch) : null;
    return !(tw && tw.live); // Twitchで配信中ならYouTube確認は不要（Twitch優先のため）
  });
  if (ytTargets.length > 0) {
    // まとめ確認が失敗した回は「確認済み」にしない（次回リクエストで再挑戦する）
    let sweepOk = true;
    const ytResults = await fetchYouTubeLive(env, ytTargets).catch((e) => {
      sweepOk = false;
      ytLastError = e && e.message ? e.message : String(e);
      return new Map();
    });
    for (const [name, r] of ytResults) ytLastResults.set(name, r);
    if (doFullSweep && sweepOk) {
      ytLastFullSweepAt = now;
      ytLastError = null;
    }
  }

  const players = PLAYERS.map((p) => {
    const base = { name: p.name, agency: p.agency || null, twitch: p.twitch || null, hasYoutube: !!p.youtube };
    const tw = p.twitch ? twitchMap.get(p.twitch) : null;
    if (tw && tw.live) return { ...base, ...tw };
    const yt = ytLastResults.get(p.name);
    if (yt && yt.live) return { ...base, ...yt };
    return { ...base, ...offlineEntry(p) };
  });

  const data = { checkedAt, count: players.length, players };
  // YouTube確認が失敗している間だけ、原因調査用にエラー内容をJSONへ含める
  if (ytLastError) data.ytError = ytLastError;
  return { data, degraded: twitchFailed };
}

function offlineEntry(p) {
  return {
    live: false,
    platform: null,
    title: null,
    game: null,
    viewers: null,
    startedAt: null,
    thumbnailUrl: null,
    // オフライン時のリンク先はチャンネルページ（Twitch優先、無ければYouTube）
    watchUrl: p.twitch
      ? `https://www.twitch.tv/${p.twitch}`
      : p.youtube && p.youtube.id
        ? `https://www.youtube.com/channel/${p.youtube.id}`
        : null,
  };
}

// ------------------------------------------------------------
// Twitch (Helix API)
// ------------------------------------------------------------
async function getTwitchToken(env) {
  if (twitchToken && twitchToken.expiresAt > Date.now() + 60 * 1000) {
    return twitchToken.value;
  }
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) throw new Error("twitch token failed: " + res.status);
  const j = await res.json();
  twitchToken = {
    value: j.access_token,
    expiresAt: Date.now() + (j.expires_in || 3600) * 1000,
  };
  return twitchToken.value;
}

function twitchHeaders(env, token) {
  return { "Client-Id": env.TWITCH_CLIENT_ID, "Authorization": `Bearer ${token}` };
}

// user_login を100件ずつまとめて問い合わせる（Helix の上限は1回100件）
async function fetchTwitchStreams(env) {
  const token = await getTwitchToken(env);
  const logins = [...new Set(PLAYERS.map((p) => p.twitch).filter(Boolean))];
  const map = new Map();
  for (let i = 0; i < logins.length; i += 100) {
    const qs = logins.slice(i, i + 100).map((l) => `user_login=${encodeURIComponent(l)}`).join("&");
    const res = await fetch(`https://api.twitch.tv/helix/streams?${qs}&first=100`, {
      headers: twitchHeaders(env, token),
    });
    if (!res.ok) throw new Error("twitch streams failed: " + res.status);
    const j = await res.json();
    for (const s of j.data || []) {
      map.set(s.user_login.toLowerCase(), {
        live: true,
        platform: "twitch",
        title: s.title || null,
        game: s.game_name || null,
        viewers: typeof s.viewer_count === "number" ? s.viewer_count : null,
        startedAt: s.started_at || null,
        thumbnailUrl: s.thumbnail_url
          ? s.thumbnail_url.replace("{width}", "440").replace("{height}", "248")
          : null,
        watchUrl: `https://www.twitch.tv/${s.user_login}`,
      });
    }
  }
  return map;
}

// ------------------------------------------------------------
// YouTube (Data API v3) ― クォータ節約設計
//
// 使わないもの: search.list（1回100ユニットと高額なので禁止）
// 使うもの（すべて1ユニット/回）:
//   channels.list      … ハンドル→ID変換と「アップロード済み動画」リストIDの取得
//   playlistItems.list … 各チャンネルの最新動画3件のID取得（チャンネルごとに1回）
//   videos.list        … 動画の詳細を最大50件まとめて取得し、
//                        snippet.liveBroadcastContent === "live" のものを配信中と判定
//
// つまり「最新動画の中にライブ中のものがあるか」で判定する。
// ライブ配信は開始すると最新動画として並ぶため、この方法で検出できる。
// ------------------------------------------------------------
const YT_API = "https://www.googleapis.com/youtube/v3";

async function ytGet(env, path, params) {
  const qs = new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY });
  const res = await fetch(`${YT_API}/${path}?${qs}`);
  if (!res.ok) {
    // 診断用に、APIが返した理由（quotaExceeded / keyInvalid など）も含める
    let detail = "";
    try {
      const ej = await res.json();
      const reason = ej.error && ej.error.errors && ej.error.errors[0] && ej.error.errors[0].reason;
      const msg = ej.error && ej.error.message;
      detail = [reason, msg].filter(Boolean).join(" / ");
    } catch (e) { /* 本文が読めない場合はステータスだけ */ }
    throw new Error(`youtube ${path} failed: ` + res.status + (detail ? " (" + detail + ")" : ""));
  }
  return res.json();
}

// ハンドルしか分からない人はチャンネルIDへ変換（初回だけ・メモリ保存）
async function resolveYouTubeChannelId(env, player) {
  if (!player.youtube) return null;
  if (player.youtube.id) return player.youtube.id;
  const handle = player.youtube.handle;
  if (ytChannelIdCache.has(handle)) return ytChannelIdCache.get(handle);
  const j = await ytGet(env, "channels", { part: "id", forHandle: handle });
  const id = j.items && j.items[0] && j.items[0].id;
  if (id) ytChannelIdCache.set(handle, id);
  return id || null;
}

// チャンネルの「アップロード済み動画」プレイリストID（最大50件まとめて取得・メモリ保存）
async function getUploadsPlaylistIds(env, channelIds) {
  const missing = channelIds.filter((id) => !ytUploadsCache.has(id));
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const j = await ytGet(env, "channels", {
      part: "contentDetails",
      id: batch.join(","),
    });
    for (const item of j.items || []) {
      const uploads = item.contentDetails?.relatedPlaylists?.uploads;
      if (uploads) ytUploadsCache.set(item.id, uploads);
    }
  }
  return ytUploadsCache;
}

// targets（PLAYERSの要素の配列）についてYouTube配信中かどうかを返す
// 戻り値: Map<名前, 結果>（確認した全員分。配信していなければ live:false）
async function fetchYouTubeLive(env, targets) {
  const results = new Map();
  for (const p of targets) {
    results.set(p.name, { live: false, platform: null, title: null, game: null, viewers: null, startedAt: null, thumbnailUrl: null, watchUrl: null });
  }

  // APIの成否を数える（1人の失敗で全体を止めない。全部失敗なら例外にして、
  // 呼び出し側で「まとめ確認済み」にしないようにする）
  let apiOk = 0;
  let apiFail = 0;
  let lastError = null;

  // 1) チャンネルIDをそろえる
  const withChannel = [];
  for (const p of targets) {
    try {
      const channelId = await resolveYouTubeChannelId(env, p);
      if (channelId) withChannel.push({ player: p, channelId });
    } catch (e) {
      apiFail++;
      lastError = e && e.message ? e.message : String(e);
    }
  }
  if (withChannel.length === 0) {
    if (apiFail > 0) throw new Error("youtube channel resolve failed: " + (lastError || "unknown"));
    return results;
  }

  // 2) アップロード済みプレイリストIDをそろえる（失敗したらキャッシュ分だけで続ける）
  let uploads;
  try {
    uploads = await getUploadsPlaylistIds(env, withChannel.map((c) => c.channelId));
  } catch (e) {
    apiFail++;
    lastError = e && e.message ? e.message : String(e);
    uploads = ytUploadsCache;
  }

  // 3) 各チャンネルの最新動画（最大3件）のIDを集める（チャンネルごとに1ユニット）
  const videoOwner = new Map(); // videoId -> player
  const videoIds = [];
  for (const { player, channelId } of withChannel) {
    const playlistId = uploads.get(channelId);
    if (!playlistId) continue;
    let j;
    try {
      j = await ytGet(env, "playlistItems", {
        part: "contentDetails",
        playlistId,
        maxResults: "3",
      });
      apiOk++;
    } catch (e) {
      apiFail++;
      lastError = e && e.message ? e.message : String(e);
      continue;
    }
    for (const item of j.items || []) {
      const vid = item.contentDetails?.videoId;
      if (vid) {
        videoIds.push(vid);
        videoOwner.set(vid, player);
      }
    }
  }
  if (videoIds.length === 0) {
    if (apiFail > 0 && apiOk === 0) throw new Error("youtube playlist fetch failed: " + (lastError || "unknown"));
    return results;
  }

  // 4) 動画詳細をまとめて取得し、ライブ中のものを拾う（50件ごとに1ユニット）
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    let j;
    try {
      j = await ytGet(env, "videos", {
        part: "snippet,liveStreamingDetails",
        id: batch.join(","),
      });
      apiOk++;
    } catch (e) {
      apiFail++;
      lastError = e && e.message ? e.message : String(e);
      continue;
    }
    for (const v of j.items || []) {
      if (v.snippet?.liveBroadcastContent !== "live") continue;
      // 「待機中」の枠はノーカウント：実際に開始した配信だけを数える
      // （開始時刻が入っていない＝まだ始まっていない枠）
      if (!v.liveStreamingDetails?.actualStartTime) continue;
      if (v.liveStreamingDetails?.actualEndTime) continue;
      const player = videoOwner.get(v.id);
      if (!player) continue;
      const thumbs = v.snippet.thumbnails || {};
      const thumb = thumbs.maxres || thumbs.high || thumbs.medium || thumbs.default;
      const concurrent = v.liveStreamingDetails?.concurrentViewers;
      results.set(player.name, {
        live: true,
        platform: "youtube",
        title: v.snippet.title || null,
        game: null, // YouTube APIではゲーム名は取得しない
        viewers: concurrent != null ? Number(concurrent) : null,
        startedAt: v.liveStreamingDetails?.actualStartTime || null,
        thumbnailUrl: thumb ? thumb.url : null,
        watchUrl: `https://www.youtube.com/watch?v=${v.id}`,
      });
    }
  }
  // 成功した取得が1件も無く失敗だけがあった回は、確認できていないものとして投げる
  if (apiFail > 0 && apiOk === 0) throw new Error("youtube fetch failed: " + (lastError || "unknown"));
  return results;
}
