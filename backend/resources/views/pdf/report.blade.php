<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: DejaVu Sans, sans-serif; font-size: 9px; color: #0f172a; }
        h1 { margin: 0 0 2px; font-size: 14px; color: #1e3a8a; }
        .meta { color: #475569; margin-bottom: 10px; font-size: 9px; }
        .summary { margin-bottom: 10px; padding: 8px; background: #f1f5f9; border-left: 3px solid #1e3a8a; }
        .summary span { display: inline-block; margin-right: 16px; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th { background: #1e3a8a; color: #ffffff; padding: 5px; text-align: left; font-size: 8.5px; }
        td { border: 1px solid #cbd5e1; padding: 4px 5px; font-size: 8px; vertical-align: top; }
        tr:nth-child(even) td { background: #f8fafc; }
        .text-right { text-align: right; }
        .minus { color: #b91c1c; font-weight: bold; }
    </style>
</head>
<body>
    <h1>{{ $title }}</h1>
    <div class="meta">
        PT LPK Bahasa Jepang Nusantara · Dicetak pada {{ now()->timezone('Asia/Jakarta')->format('d-m-Y H:i') }} WIB
        @if(!empty($subtitle)) · {{ $subtitle }} @endif
    </div>

    @if(!empty($summary))
    <div class="summary">
        @foreach($summary as $label => $value)
            <span><strong>{{ $label }}:</strong> {{ $value }}</span>
        @endforeach
    </div>
    @endif

    <table>
        <thead>
            <tr>
                @foreach($headings as $heading)
                    <th>{{ $heading }}</th>
                @endforeach
            </tr>
        </thead>
        <tbody>
            @forelse($rows as $row)
                <tr>
                    @foreach($row as $cell)
                        <td>{{ $cell }}</td>
                    @endforeach
                </tr>
            @empty
                <tr>
                    <td colspan="{{ count($headings) }}" style="text-align:center;color:#64748b;padding:12px;">
                        Tidak ada data untuk filter yang dipilih.
                    </td>
                </tr>
            @endforelse
        </tbody>
    </table>
</body>
</html>
