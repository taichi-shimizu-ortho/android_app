import ProtocolTimerPage, { type ProtocolTimerConfig } from '../components/ProtocolTimerPage';

const dabConfig: ProtocolTimerConfig = {
    protocol_name: 'IHC DAB',
    page_title: '免疫組織化学 (パラフィン切片) DAB発色',
    notification_title: 'IHC DAB タイマー完了',
    storage_key: 'ihcDabTimerState',
    recording_key: 'ihcDabRecording',
    theme_color: '#8d4e1f',
    theme_bg: '#fdf3e7',
    theme_border: '#f0d5b8',
    prep_title: '📋 試薬調製・補足メモ（※1〜※3）',
    prep_notes: [
        {
            label: '※1 賦活化バッファー',
            text: '必要に応じて、グリシンバッファー（pH3.0）、トリスバッファー（pH9.0）を使用する。軟骨を見たい場合は 2.5% ヒアルロニダーゼ（冷凍庫・50µLくらい）を 37℃ 60分。'
        },
        {
            label: '※2 抗体希釈液',
            text: '20倍希釈した Blocking One Histo で一次抗体を希釈する（または抗体希釈 Solution で希釈。例：一次抗体 1:100）。'
        },
        {
            label: '※3 DAB反応液調製（遮光）',
            text: '0.5M Tris-HCl バッファー 15mL、Milli Q 135mL、DAB タブレット 1粒、イミダゾール 0.05g を遮光下で混ぜ、使用直前に過酸化水素水 70µL を加える。',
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
                    description: '軟骨を見たい場合（冷凍庫・50µLくらい）。※1 必要に応じてグリシンバッファー(pH3.0)またはトリスバッファー(pH9.0)を使用。'
                },
                { num: 3, name: '洗浄：PBS I', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                { num: 3, name: '洗浄：PBS II', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                {
                    num: 4,
                    name: 'ブロッキング（内因性POD失活）',
                    time_seconds: 20 * 60,
                    reagent: '0.3% 過酸化水素水 in メタノール',
                    description: '内因性ペルオキシダーゼ失活。'
                },
                { num: 4, name: '洗浄：PBS I', time_seconds: 5 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                { num: 4, name: '洗浄：PBS II', time_seconds: 5 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                {
                    num: 5,
                    name: 'ブロッキング（Blocking one Histo）',
                    time_seconds: 10 * 60,
                    reagent: 'Blocking one Histo',
                    description: '非特異的反応をブロック。'
                },
                { num: 5, name: '洗浄：0.1% tween20-PBS', time_seconds: 5 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                {
                    num: 6,
                    name: '一次抗体（over night）',
                    time_seconds: 0,
                    temp: '冷蔵庫 (4℃)',
                    reagent: '抗体希釈液（※2）',
                    description: '例：1:100。20倍希釈した Blocking One Histo または Solution で希釈し、冷蔵庫で over night。'
                }
            ]
        },
        {
            day: 2,
            title: '2日目：二次抗体〜DAB発色・封入',
            steps: [
                { num: 6, name: '洗浄：冷PBS（軽く流す）', time_seconds: 0, reagent: '冷PBS', description: '軽く流す。' },
                { num: 6, name: '洗浄：0.1% tween20-PBS (1/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 6, name: '洗浄：0.1% tween20-PBS (2/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 7, name: '二次抗体', time_seconds: 60 * 60, reagent: '抗体希釈液（※2）', description: '1時間反応。' },
                { num: 7, name: '洗浄：冷PBS（軽く流す）', time_seconds: 0, reagent: '冷PBS', description: '軽く流す。' },
                { num: 7, name: '洗浄：0.1% tween20-PBS (1/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 7, name: '洗浄：0.1% tween20-PBS (2/2)', time_seconds: 10 * 60, reagent: '0.1% tween20-PBS', description: 'シェーカーで揺する。' },
                { num: 7, name: '洗浄：PBS', time_seconds: 10 * 60, reagent: 'PBS', description: 'シェーカーで揺する。' },
                {
                    num: 8,
                    name: '発色：DAB反応（8分+α）',
                    time_seconds: 8 * 60,
                    temp: '遮光',
                    reagent: 'DAB反応液（※3）',
                    adjustable: true,
                    description: '遮光下で反応（8分+α）。※3 0.5M Tris-HCl 15mL + Milli Q 135mL + DAB 1粒 + イミダゾール 0.05g、使用直前に過酸化水素水 70µL 添加。'
                },
                { num: 8, name: '洗浄：DDW', time_seconds: 5 * 60, reagent: 'DDW' },
                {
                    num: 9,
                    name: '核染色：Hematoxylin',
                    time_seconds: 30,
                    reagent: 'Hematoxylin',
                    adjustable: true,
                    description: '30秒。'
                },
                { num: 9, name: '洗浄：流水', time_seconds: 5 * 60, reagent: '流水' },
                { num: 10, name: '脱水：70% アルコール', time_seconds: 1 * 60, reagent: '70% アルコール' },
                { num: 10, name: '脱水：80% アルコール', time_seconds: 1 * 60, reagent: '80% アルコール' },
                { num: 10, name: '脱水：90% アルコール', time_seconds: 1 * 60, reagent: '90% アルコール' },
                { num: 10, name: '脱水：95% アルコール', time_seconds: 1 * 60, reagent: '95% アルコール' },
                { num: 10, name: '脱水：100% アルコール I', time_seconds: 2 * 60, reagent: '100% アルコール' },
                { num: 10, name: '脱水：100% アルコール II', time_seconds: 2 * 60, reagent: '100% アルコール' },
                { num: 10, name: '透徹：キシレン I', time_seconds: 2 * 60, reagent: 'キシレン' },
                { num: 10, name: '透徹：キシレン II', time_seconds: 2 * 60, reagent: 'キシレン' },
                { num: 10, name: '透徹：キシレン III', time_seconds: 2 * 60, reagent: 'キシレン' },
                { num: 10, name: '封入', time_seconds: 0 },
                { num: 11, name: '観察', time_seconds: 0 }
            ]
        }
    ]
};

export default function IhcDab() {
    return <ProtocolTimerPage config={dabConfig} />;
}
