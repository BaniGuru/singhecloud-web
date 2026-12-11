<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;

/**
 * Builds pankti timings for the Sehaj Paath audio of each reader from its alignment JSON files.
 *
 * Each file holds "sections" of audio. A section has start/end times, the Gurmukhi it covers
 * (gurbani_ascii), the line ids it covers and, for some readers, word-level timings. Sections don't
 * map 1:1 to panktis:
 *  - one pankti can be split over several sections  -> pieces of the same line are merged
 *  - one section can hold several panktis (joined)   -> spoken words are aligned to the Gurmukhi
 *    words to find where each pankti ends inside the section; without word timings the section is
 *    shared out by each pankti's number of words
 *
 * The result is a time-ordered list of segments: [line_id, start_time, end_time].
 */
class SehajPaathTimingService
{
    public const DEFAULT_READER = 'sarwan';

    /**
     * Readers: audio folder under public/, folder of each Ang (sprintf with the Ang), its JSON file and
     * the last Ang of the reader's dataset (an Ang whose files aren't deployed returns 404).
     */
    public const READERS = [
        'sarwan' => [
            'name' => 'Bhai Sarwan Singh',
            'dir' => 'audio/sggs_bhai_sarwan_singh_sehaj_paath',
            'ang_dir' => 'sggs_bhai_sarwan_singh_sehaj_paath_ang%d',
            'file' => 'aligned_transcript.json',
            'last_ang' => 1430,
        ],
        'mehnga' => [
            'name' => 'Giani Mehnga Singh',
            'dir' => 'audio/sggs_giani_mehnga_singh_ang_by_ang',
            'ang_dir' => 'SGGS_Ang_%04d - Giani Mehnga Singh',
            'file' => 'aligned_transcript.json',
            'last_ang' => 1430,
        ],
    ];

    // Alignment scores
    private const SCORE_MATCH = 3;      // spoken word starts with the same letter as the Gurmukhi word

    private const SCORE_NUMBER = 1;     // a number (e.g. "1" in "mhlw 1") read aloud as a word

    private const SCORE_MISMATCH = -1;  // word mis-heard

    private const SCORE_SKIP_WORD = -2; // Gurmukhi word not spoken / spoken word not in Gurmukhi

    /** GurbaniAkhar (ASCII) letter -> Unicode base letter, used to compare first letters. */
    private const ASCII_LETTERS = [
        'a' => 'ੳ', 'A' => 'ਅ', 'e' => 'ੲ', 'E' => 'ੳ', 's' => 'ਸ', 'h' => 'ਹ',
        'k' => 'ਕ', 'K' => 'ਖ', 'g' => 'ਗ', 'G' => 'ਘ', '|' => 'ਙ',
        'c' => 'ਚ', 'C' => 'ਛ', 'j' => 'ਜ', 'J' => 'ਝ', '\\' => 'ਞ',
        't' => 'ਟ', 'T' => 'ਠ', 'f' => 'ਡ', 'F' => 'ਢ', 'x' => 'ਣ',
        'q' => 'ਤ', 'Q' => 'ਥ', 'd' => 'ਦ', 'D' => 'ਧ', 'n' => 'ਨ',
        'p' => 'ਪ', 'P' => 'ਫ', 'b' => 'ਬ', 'B' => 'ਭ', 'm' => 'ਮ',
        'X' => 'ਯ', 'r' => 'ਰ', 'l' => 'ਲ', 'v' => 'ਵ', 'V' => 'ੜ',
        'S' => 'ਸ', '^' => 'ਖ', 'Z' => 'ਗ', 'z' => 'ਜ', '&' => 'ਫ', 'L' => 'ਲ',
    ];

    /** Unicode independent vowels and nukta letters -> base letter. */
    private const UNICODE_BASE = [
        "\u{0A06}" => "\u{0A05}", "\u{0A10}" => "\u{0A05}", "\u{0A14}" => "\u{0A05}", // ਆ ਐ ਔ -> ਅ
        "\u{0A07}" => "\u{0A72}", "\u{0A08}" => "\u{0A72}", "\u{0A0F}" => "\u{0A72}", // ਇ ਈ ਏ -> ੲ
        "\u{0A09}" => "\u{0A73}", "\u{0A0A}" => "\u{0A73}", "\u{0A13}" => "\u{0A73}", // ਉ ਊ ਓ -> ੳ
        "\u{0A36}" => "\u{0A38}", "\u{0A59}" => "\u{0A16}", "\u{0A5A}" => "\u{0A17}", // ਸ਼ ਖ਼ ਗ਼
        "\u{0A5B}" => "\u{0A1C}", "\u{0A5E}" => "\u{0A2B}", "\u{0A33}" => "\u{0A32}", // ਜ਼ ਫ਼ ਲ਼
    ];

    public static function hasReader(string $reader): bool
    {
        return isset(self::READERS[$reader]);
    }

    /**
     * Readers for the listen page.
     *
     * @return array<int, array{id: string, name: string, last_ang: int}>
     */
    public function readers(): array
    {
        $readers = [];
        foreach (self::READERS as $id => $config) {
            $readers[] = ['id' => $id, 'name' => $config['name'], 'last_ang' => $this->lastAng($id)];
        }

        return $readers;
    }

    public function audioUrl(string $reader, int $ang): ?string
    {
        $data = $this->aligned($reader, $ang);
        if (! $data) {
            return null;
        }

        $config = self::READERS[$reader];
        $segments = [...explode('/', $config['dir']), sprintf($config['ang_dir'], $ang), $data['audio_file']];

        return '/'.implode('/', array_map('rawurlencode', $segments));
    }

    /** Line ids referenced by an Ang's audio. */
    public function lineIds(string $reader, int $ang): array
    {
        $data = $this->aligned($reader, $ang);
        if (! $data) {
            return [];
        }

        return array_values(array_unique(array_merge(...array_map(
            fn ($section) => $section['line_ids'] ?? [],
            $data['sections'] ?: [[]]
        ))));
    }

    /** Last Ang of the reader's dataset. */
    public function lastAng(string $reader): int
    {
        return self::READERS[$reader]['last_ang'];
    }

    /**
     * Time-ordered pankti segments for an Ang.
     *
     * @param  array<string, string>  $lineGurmukhi  line id => GurbaniAkhar text of the full line
     * @return array<int, array{line_id: string, start_time: float, end_time: float}>
     */
    public function segments(string $reader, int $ang, array $lineGurmukhi): array
    {
        $data = $this->aligned($reader, $ang);
        if (! $data) {
            return [];
        }

        $pieces = [];
        foreach ($data['sections'] as $section) {
            array_push($pieces, ...$this->sectionPieces($section, $lineGurmukhi));
        }

        // Merge consecutive pieces of the same line (a pankti split over several sections)
        $segments = [];
        foreach ($pieces as $piece) {
            $last = count($segments) - 1;
            if ($last >= 0 && $segments[$last]['line_id'] === $piece['line_id']) {
                $segments[$last]['end_time'] = max($segments[$last]['end_time'], $piece['end_time']);
            } else {
                $segments[] = $piece;
            }
        }

        return $segments;
    }

    private function alignedPath(string $reader, int $ang): string
    {
        $config = self::READERS[$reader];

        return public_path($config['dir'].'/'.sprintf($config['ang_dir'], $ang).'/'.$config['file']);
    }

    private function aligned(string $reader, int $ang): ?array
    {
        $path = $this->alignedPath($reader, $ang);
        if (! is_file($path)) {
            return null;
        }

        return Cache::remember("sehaj_paath:aligned:$reader:$ang:".filemtime($path), now()->addDay(), function () use ($path) {
            $data = json_decode(file_get_contents($path), true);

            return is_array($data) && isset($data['sections']) ? $data : null;
        });
    }

    /**
     * Split one section into per-line pieces.
     *
     * @return array<int, array{line_id: string, start_time: float, end_time: float}>
     */
    private function sectionPieces(array $section, array $lineGurmukhi): array
    {
        $lineIds = array_values(array_filter($section['line_ids'] ?? [], fn ($id) => isset($lineGurmukhi[$id])));
        if (! $lineIds) {
            return [];
        }

        $start = (float) $section['start_time'];
        $end = (float) $section['end_time'];
        $words = $section['words'] ?? [];

        if (count($lineIds) === 1) {
            return [['line_id' => $lineIds[0], 'start_time' => $start, 'end_time' => $end]];
        }

        // Which line each Gurmukhi word of the section belongs to
        $tokens = $this->tokens($section['gurbani_ascii'] ?? '');
        $tokenLines = $this->tokenLines($tokens, $lineIds, $lineGurmukhi);

        if (! $words) {
            return $this->splitByWordCount($lineIds, $tokenLines, $start, $end);
        }

        // Which Gurmukhi word each spoken word matches -> its line
        $wordTokens = $this->alignWords($words, $tokens);
        $wordLines = [];
        $previous = 0;
        foreach ($wordTokens as $i => $tokenIndex) {
            $lineIndex = $tokenIndex === null ? $previous : $tokenLines[$tokenIndex];
            // Lines only move forward in time
            $wordLines[$i] = $previous = max($previous, $lineIndex);
        }

        $pieces = [];
        $lastIndex = count($lineIds) - 1;
        foreach ($lineIds as $lineIndex => $lineId) {
            $lineWords = array_keys(array_filter($wordLines, fn ($l) => $l === $lineIndex));

            if ($lineWords) {
                $pieceStart = (float) $words[$lineWords[0]]['start'];
                $pieceEnd = (float) $words[end($lineWords)]['end'];
            } else {
                // Nothing spoken was matched to this line: zero length at the current position
                $pieceStart = $pieceEnd = $pieces ? end($pieces)['end_time'] : $start;
            }

            if ($lineIndex === 0) {
                $pieceStart = min($start, $pieceStart);
            }
            if ($lineIndex === $lastIndex) {
                $pieceEnd = max($end, $pieceEnd);
            }

            $pieces[] = ['line_id' => $lineId, 'start_time' => $pieceStart, 'end_time' => $pieceEnd];
        }

        return $pieces;
    }

    /**
     * Without word timings: share the section's time between its lines by their number of words.
     *
     * @return array<int, array{line_id: string, start_time: float, end_time: float}>
     */
    private function splitByWordCount(array $lineIds, array $tokenLines, float $start, float $end): array
    {
        $counts = array_fill(0, count($lineIds), 0);
        foreach ($tokenLines as $lineIndex) {
            $counts[$lineIndex]++;
        }
        $total = array_sum($counts);
        if ($total === 0) {
            $counts = array_fill(0, count($lineIds), 1);
            $total = count($lineIds);
        }

        $pieces = [];
        $time = $start;
        foreach ($lineIds as $lineIndex => $lineId) {
            $pieceEnd = $lineIndex === count($lineIds) - 1 ? $end : $time + ($end - $start) * $counts[$lineIndex] / $total;
            $pieces[] = ['line_id' => $lineId, 'start_time' => $time, 'end_time' => $pieceEnd];
            $time = $pieceEnd;
        }

        return $pieces;
    }

    /** Gurmukhi words, without "]" / "]1]" markers. */
    private function tokens(string $ascii): array
    {
        return array_values(array_filter(
            preg_split('/\s+/', trim($ascii)) ?: [],
            fn ($t) => $t !== '' && ! preg_match('/^(?=.*\])[\]\d]+$/', $t)
        ));
    }

    /**
     * Line index for each section token. The first line may start part-way (continued from the previous
     * section) and the last line may end part-way (continued in the next section).
     */
    private function tokenLines(array $tokens, array $lineIds, array $lineGurmukhi): array
    {
        $lineTokens = array_map(fn ($id) => $this->tokens($lineGurmukhi[$id]), $lineIds);
        $result = [];
        $pos = 0;
        $count = count($tokens);

        foreach ($lineTokens as $lineIndex => $words) {
            $take = count($words);

            if ($lineIndex === 0) {
                // Longest suffix of the first line that starts the section
                for ($offset = 0; $offset < count($words); $offset++) {
                    $suffix = array_slice($words, $offset);
                    if ($suffix === array_slice($tokens, 0, count($suffix))) {
                        $take = count($suffix);
                        break;
                    }
                }
            }

            $take = min($take, $count - $pos);
            for ($i = 0; $i < $take; $i++) {
                $result[$pos++] = $lineIndex;
            }
        }

        // Anything left over (unexpected text) belongs to the last line
        while ($pos < $count) {
            $result[$pos++] = count($lineIds) - 1;
        }

        return $result;
    }

    /**
     * Align spoken words to Gurmukhi tokens (Needleman-Wunsch on first letters).
     *
     * @return array<int, int|null> spoken word index => token index (null if not matched)
     */
    private function alignWords(array $words, array $tokens): array
    {
        $n = count($words);
        $m = count($tokens);
        $wordKeys = array_map(fn ($w) => $this->unicodeKey($w['word'] ?? ''), $words);
        $tokenKeys = array_map(fn ($t) => $this->asciiKey($t), $tokens);
        $isNumber = array_map(fn ($t) => (bool) preg_match('/^\d+$/', $t), $tokens);

        $skipToken = fn ($j) => $isNumber[$j] ? 0 : self::SCORE_SKIP_WORD;

        // score[i][j]: best score aligning first i words with first j tokens
        $score = array_fill(0, $n + 1, array_fill(0, $m + 1, 0));
        $move = array_fill(0, $n + 1, array_fill(0, $m + 1, ''));
        for ($i = 1; $i <= $n; $i++) {
            $score[$i][0] = $score[$i - 1][0] + self::SCORE_SKIP_WORD;
            $move[$i][0] = 'w';
        }
        for ($j = 1; $j <= $m; $j++) {
            $score[0][$j] = $score[0][$j - 1] + $skipToken($j - 1);
            $move[0][$j] = 't';
        }

        for ($i = 1; $i <= $n; $i++) {
            for ($j = 1; $j <= $m; $j++) {
                $pair = match (true) {
                    $isNumber[$j - 1] => self::SCORE_NUMBER,
                    $wordKeys[$i - 1] !== '' && $wordKeys[$i - 1] === $tokenKeys[$j - 1] => self::SCORE_MATCH,
                    default => self::SCORE_MISMATCH,
                };

                $best = $score[$i - 1][$j - 1] + $pair;
                $step = 'd';
                if (($s = $score[$i - 1][$j] + self::SCORE_SKIP_WORD) > $best) {
                    $best = $s;
                    $step = 'w';
                }
                if (($s = $score[$i][$j - 1] + $skipToken($j - 1)) > $best) {
                    $best = $s;
                    $step = 't';
                }

                $score[$i][$j] = $best;
                $move[$i][$j] = $step;
            }
        }

        $result = array_fill(0, $n, null);
        for ($i = $n, $j = $m; $i > 0 || $j > 0;) {
            $step = $move[$i][$j];
            if ($step === 'd') {
                $result[--$i] = --$j;
            } elseif ($step === 'w') {
                $i--;
            } else {
                $j--;
            }
        }

        return $result;
    }

    /** First letter of a GurbaniAkhar word as a Unicode base letter. */
    private function asciiKey(string $token): string
    {
        if (str_starts_with($token, '<>')) {
            return 'ੴ';
        }

        foreach (str_split($token) as $char) {
            if (isset(self::ASCII_LETTERS[$char])) {
                return self::ASCII_LETTERS[$char];
            }
        }

        return '';
    }

    /** First letter of a Unicode Gurmukhi word as a base letter. */
    private function unicodeKey(string $word): string
    {
        $first = mb_substr(trim($word), 0, 1);

        return self::UNICODE_BASE[$first] ?? $first;
    }
}
