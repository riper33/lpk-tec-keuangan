<?php

use Illuminate\Support\Facades\Schedule;

// Tandai otomatis tagihan jatuh tempo menjadi 'terlambat' setiap hari pukul 00:05 WIB
Schedule::command('invoices:mark-overdue')
    ->dailyAt('00:05')
    ->timezone('Asia/Jakarta')
    ->withoutOverlapping();

// Backup database MySQL otomatis setiap hari pukul 02:00 WIB
Schedule::command('db:backup')
    ->dailyAt('02:00')
    ->timezone('Asia/Jakarta')
    ->withoutOverlapping();
