import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';

const cellThawConfig: ProtocolTimerConfig = {
    protocol_name: '細胞解凍',
    page_title: '細胞解凍（立ち上げ）',
    notification_title: '細胞解凍 タイマー完了',
    storage_key: 'cellThawTimerState',
    recording_key: 'cellThawRecording',
    theme_color: '#0277bd',
    theme_bg: '#e1f5fe',
    theme_border: '#b3e5fc',
    prep_title: '📋 メディウム作成レシピ（α-MEM Total 200 mL）',
    prep_notes: [
        {
            label: 'メディウム組成（計 200 mL）',
            text: 'α-MEM 178 mL ＋ FBS 20 mL ＋ Streptomycin-Penicillin 2 mL',
            highlight: true
        },
        {
            label: '準備物',
            text: 'ビーカー（熱くないお湯）、φ60mm シャーレ 1 個、50 mL チューブ 1 本（培養液 19 mL）、遠心機（4℃ 設定）'
        },
        {
            label: '融解時の注意',
            text: 'すべては溶かし切らないこと。コンタミ防止のためバイアルの口はお湯につけないこと。'
        }
    ],
    days: [
        {
            day: 1,
            title: '細胞解凍（手順 1〜8）',
            steps: [
                {
                    num: 1,
                    name: 'お湯の準備',
                    time_seconds: 0,
                    description: 'ビーカーに熱くないお湯を準備する。'
                },
                {
                    num: 2,
                    name: '器具・遠心機・培養液の準備',
                    time_seconds: 0,
                    temp: '4℃',
                    reagent: '培養液 19 mL',
                    description: 'φ60mm シャーレ 1 個、50 mL チューブ 1 本、遠心機を 4℃ に設定して準備する。50 mL チューブに培養液を 19 mL 入れる。'
                },
                {
                    num: 3,
                    name: '細胞の取り出し・融解',
                    time_seconds: 0,
                    temp: '-80℃ → お湯',
                    description: '細胞を -80℃ から取り出し、お湯で溶かす。（※すべては溶かさない。バイアルの口はお湯につけない）'
                },
                {
                    num: 4,
                    name: '培養液の添加・チューブ移送',
                    time_seconds: 0,
                    reagent: '培養液 1 mL → 50 mL チューブ (19 mL)',
                    description: 'バイアルに培養液 1 mL をピペットで加え、あふれないように混ぜる。50 mL チューブに移してメディウムと混ぜる。'
                },
                {
                    num: 5,
                    name: '遠心分離・上清廃棄',
                    time_seconds: 2 * 60,
                    temp: '4℃',
                    reagent: '1500 rpm / 2 min',
                    adjustable: true,
                    description: '1500 rpm、2分間、4℃ で遠心を行う。遠心後、上清を捨てる。'
                },
                {
                    num: 6,
                    name: '再懸濁・シャーレへ播種',
                    time_seconds: 0,
                    reagent: '培養液 4 mL',
                    description: '培養液 4 mL を加えて懸濁し、φ60mm シャーレへまく。'
                },
                {
                    num: 7,
                    name: '細胞の均等分散',
                    time_seconds: 0,
                    description: 'シャーレを地面（作業台）につけたまま縦横にゆする。'
                },
                {
                    num: 8,
                    name: 'インキュベート',
                    time_seconds: 0,
                    temp: '37℃',
                    description: '37℃ インキュベーターへ入れる。'
                }
            ]
        },
        {
            day: 2,
            title: 'メディウム作成 (200 mL)',
            steps: [
                {
                    num: 1,
                    name: 'α-MEM 準備',
                    time_seconds: 0,
                    reagent: 'α-MEM 178 mL',
                    description: 'α-MEM を 178 mL 準備する。'
                },
                {
                    num: 2,
                    name: 'FBS 添加',
                    time_seconds: 0,
                    reagent: 'FBS 20 mL',
                    description: 'FBS 20 mL を加える（終濃度 10%）。'
                },
                {
                    num: 3,
                    name: 'Streptomycin-Penicillin 添加',
                    time_seconds: 0,
                    reagent: 'Streptomycin-Penicillin 2 mL',
                    description: 'Streptomycin-Penicillin 2 mL を加える（終濃度 1%）。'
                },
                {
                    num: 4,
                    name: '混和・確認',
                    time_seconds: 0,
                    reagent: 'Total 200 mL',
                    description: '合計 200 mL を確認し、よく混和する。'
                }
            ]
        }
    ]
};

export default function CellThaw() {
    return <ProtocolTimerPage config={cellThawConfig} />;
}
