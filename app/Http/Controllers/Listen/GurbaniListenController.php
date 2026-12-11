<?php

namespace App\Http\Controllers\Listen;

use App\Services\SehajPaathTimingService;
use Inertia\Inertia;

class GurbaniListenController
{
    public function index(SehajPaathTimingService $timings)
    {
        return Inertia::render('listen/index', [
            'readers' => $timings->readers(),
        ]);
    }
}
