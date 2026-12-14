<?php

namespace App\Providers;

use App\Services\MidtransGatewayService;
use App\Services\PaymentGatewayInterface;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Adapter pattern: mudah ganti payment gateway di satu tempat
        $this->app->bind(PaymentGatewayInterface::class, MidtransGatewayService::class);
    }

    public function boot(): void
    {
        //
    }
}
