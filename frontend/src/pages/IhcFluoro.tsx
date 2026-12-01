import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';

const fluoroConfig: ProtocolTimerConfig = {
    protocol_name: 'IHC 蛍光',
    page_title: '免疫組織化学 (パラフィン切片) 蛍光',
    notification_title: 'IHC 蛍光 タイマー完了',
    storage_key: 'ihcFluoroTimerState',
    recording_key: 'ihcFluoroRecording',
    theme_color: '#00897b',
    theme_bg: '#e0f2f1',
    theme_border: '#b2dfdb',
    prep_title: '📋 試薬調製・補足メモ（※1〜※2）',
    prep_notes: [
        {
            label: '※1 賦活化バッファー',
            text: '必要に応じて、グリシンバッファー（pH3.0）、トリスバッファー（pH9.0）を使用する。'
        },
        {
            label: '※2 抗体希釈液',
            text: '20倍希釈した Blocking One Histo で一次抗体を希釈する。'
        },
        {
            label: '二次抗体・封入剤メモ',
            text: '二次抗体例：goat-anti rabbit 488 (1:500、遮光) ／ 封入剤：Chem Cruz Ultra Cruz Aqueous。',
            highlight: true
        }
    ],
    days: [
        {
            day: 1,
            title: '1日目：脱パラ〜一次抗体',
            steps: [
                { num: 1, name: '脱パラ：キシレン I', time_seconds: 5 * 60, reagent: 'キシレン' },
                { num: 1, name: '脱パラ：キシレン II', time_seconds: 5 * 60, reagent: 'キシレン' },
                { num: 1, name: '脱パラ：キシレン III', time_seconds: 5 * 60, reagent: 'キシレン' },
                { num: 1, name: '100% アルコール I', time_seconds: 5 * 60, reagent: '100% アルコール' },
                { num: 1, name: '100% アルコール II', time_seconds: 5 * 60, reagent: '100% アルコール' },
                { num: 1, name: '95% アルコール', time_seconds: 5 * 60, reagent: '95% アルコール' },
                { num: 1, name: '90% アルコール', time_seconds: 5 * 60, reagent: '90% アルコール' },
                { num: 1, name: '80% アルコール', time_seconds: 5 * 60, reagent: '80% アルコール' },
                { num: 1, name: '70% アルコール', time_seconds: 5 * 60, reagent: '70% アルコール' },
                { num: 1, name: 'DDW（軽く）', time_seconds: 0, reagent: 'DDW', description: '水をはじかなくなるまで。' },
                { num: 1, name: 'PBS 洗浄', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                { num: 2, name: 'PAPペンで切片を囲む', time_seconds: 0, reagent: 'PAPペン', description: '切片を乾燥させないように。' },
                {
                    num: 3,
                    name: '賦活化：2.5% ヒアルロニダーゼ',
                    time_seconds: 60 * 60,
                    temp: '37℃',
                    reagent: '2.5% ヒアルロニダーゼ',
                    optional: true,
                    adjustable: true,
                    description: '37℃ 60分。※1 必要に応じてグリシンバッファー(pH3.0)またはトリスバッファー(pH9.0)を使用。'
                },
                { num: 3, name: '洗浄：PBS I', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                { num: 3, name: '洗浄：PBS II', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                {
                    num: 4,
                    name: 'ブロッキング（Blocking one Histo）',
                    time_seconds: 10 * 60,
                    reagent: 'Blocking one Histo',
                    description: '非特異的反応をブロック。'
                },
                { num: 4, name: '洗浄：0.1% tween20-PBS', time_seconds: 5 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                {
                    num: 5,
                    name: '一次抗体（over night）',
                    time_seconds: 0,
                    temp: '冷蔵庫 (4℃)',
                    reagent: '抗体希釈液（※2）',
                    description: '※2 20倍希釈した Blocking One Histo で一次抗体を希釈し、冷蔵庫で over night。'
                }
            ]
        },
        {
            day: 2,
            title: '2日目：二次抗体〜封入',
            steps: [
                { num: 5, name: '洗浄：冷PBS（軽く流す）', time_seconds: 0, reagent: '冷PBS', description: '軽く流す。' },
                { num: 5, name: '洗浄：0.1% tween20-PBS (1/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 5, name: '洗浄：0.1% tween20-PBS (2/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                {
                    num: 6,
                    name: '二次抗体（遮光）',
                    time_seconds: 60 * 60,
                    temp: '遮光',
                    reagent: 'goat-anti rabbit 488 (1:500) 等',
                    description: '抗体希釈液（※2）。例：goat-anti rabbit 488 1:500、遮光して1時間反応。'
                },
                { num: 6, name: '洗浄：冷PBS（軽く流す）', time_seconds: 0, reagent: '冷PBS', description: '軽く流す。' },
                { num: 6, name: '洗浄：0.1% tween20-PBS (1/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 6, name: '洗浄：0.1% tween20-PBS (2/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 6, name: '洗浄：PBS', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                {
                    num: 7,
                    name: '封入',
                    time_seconds: 0,
                    reagent: 'Chem Cruz Ultra Cruz Aqueous',
                    description: 'Chem Cruz Ultra Cruz Aqueous で封入。'
                },
                { num: 8, name: '観察', time_seconds: 0 }
            ]
        }
    ]
};

export default function IhcFluoro() {
    return <ProtocolTimerPage config={fluoroConfig} />;
}
