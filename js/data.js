/* ==========================================================================
   POENTE — Domain Data & Revenue Simulator Model
   Loaded before js/app.js (works on file:// and HTTP)
   ========================================================================== */

(function () {
  'use strict';

  var CONFIG = {
    email: 'ola@poente.pt',
    phoneDisplay: '+351 910 000 000',
    whatsappNumber: '351910000000',
    locationLabel: 'Marisol · Aroeira · Charneca de Caparica'
  };

  var SIMULATOR = {
    zones: {
      aroeira:     { baseRate: 215, summerOcc: 0.84, shoulderOcc: 0.44, winterMonthly: 2400 },
      marisol:     { baseRate: 165, summerOcc: 0.79, shoulderOcc: 0.38, winterMonthly: 1850 },
      charneca:    { baseRate: 145, summerOcc: 0.76, shoulderOcc: 0.35, winterMonthly: 1600 },
      fonte_telha: { baseRate: 195, summerOcc: 0.86, shoulderOcc: 0.46, winterMonthly: 2150 }
    },
    typologies: {
      t2: { mult: 0.82, winterMult: 0.78 },
      t3: { mult: 1.00, winterMult: 1.00 },
      t4: { mult: 1.28, winterMult: 1.24 },
      t5: { mult: 1.58, winterMult: 1.48 }
    },
    extras: {
      pool:       0.22,
      garden:     0.08,
      near_beach: 0.10,
      ac:         0.06
    },
    summerDays: 122,    // Jun - Sep
    shoulderDays: 91,   // Apr, May, Oct
    winterMonths: 5,    // Nov - Mar
    alFee: 0.22,        // 22% full AL management
    midFee: 0.12        // 12% mid-term management
  };

  function calculateEstimate(state) {
    var zone = SIMULATOR.zones[state.zone] || SIMULATOR.zones.aroeira;
    var typo = SIMULATOR.typologies[state.typology] || SIMULATOR.typologies.t3;

    var extraMult = 1;
    for (var i = 0; i < state.extras.length; i++) {
      var key = state.extras[i];
      if (SIMULATOR.extras[key]) {
        extraMult += SIMULATOR.extras[key];
      }
    }

    var highRate = Math.round(zone.baseRate * typo.mult * extraMult);
    var shoulderRate = Math.round(highRate * 0.68);
    var summerNights = Math.round(SIMULATOR.summerDays * Math.min(0.95, zone.summerOcc + (extraMult > 1.2 ? 0.04 : 0)));
    var summerGross = summerNights * highRate;

    var shoulderNights = 0;
    var shoulderGross = 0;
    var winterGross = 0;
    var totalOccupancy = zone.summerOcc;

    if (state.strategy === 'year_round') {
      shoulderNights = Math.round(SIMULATOR.shoulderDays * zone.shoulderOcc);
      shoulderGross = shoulderNights * shoulderRate;
      var monthlyWinter = Math.round(zone.winterMonthly * typo.winterMult * (1 + (extraMult - 1) * 0.45));
      winterGross = monthlyWinter * SIMULATOR.winterMonths;
      totalOccupancy = Math.min(
        0.92,
        (summerNights + shoulderNights + Math.round(SIMULATOR.winterMonths * 30 * 0.85)) / 365
      );
    }

    var grossTotal = summerGross + shoulderGross + winterGross;
    var lowGross = Math.round((grossTotal * 0.9) / 100) * 100;
    var highGross = Math.round((grossTotal * 1.1) / 100) * 100;

    var alGross = summerGross + shoulderGross;
    var netOwner = Math.round(alGross * (1 - SIMULATOR.alFee) + winterGross * (1 - SIMULATOR.midFee));

    return {
      lowGross: lowGross,
      highGross: highGross,
      grossTotal: Math.round(grossTotal),
      netOwner: netOwner,
      highRate: highRate,
      occupancyPct: Math.round(totalOccupancy * 100),
      summerGross: Math.round(summerGross),
      shoulderGross: Math.round(shoulderGross),
      winterGross: Math.round(winterGross)
    };
  }

  var PROPERTIES = [
    {
      id: 'villa-pinhal',
      zone: 'aroeira',
      image: 'assets/images/villa-aroeira.svg',
      rate: 310,
      bedrooms: 4,
      guests: 8,
      title: {
        pt: 'Villa do Pinhal',
        en: 'Villa do Pinhal'
      },
      location: {
        pt: 'Herdade da Aroeira',
        en: 'Herdade da Aroeira'
      },
      badge: {
        pt: 'Exemplo · Portfólio',
        en: 'Sample · Portfolio'
      },
      description: {
        pt: 'Moradia contemporânea rodeada por pinheiros-mansos, com piscina aquecida, zona de barbecue e terraço virado a poente. A 5 minutos dos campos de golfe e a 10 minutos da praia da Fonte da Telha.',
        en: 'Contemporary villa surrounded by umbrella stone pines, featuring a heated pool, barbecue lounge, and west-facing terrace. 5 minutes from the golf courses and 10 minutes from Fonte da Telha beach.'
      },
      amenities: {
        pt: ['Piscina privativa', 'Jardim 600 m²', 'AC em todos os quartos', 'Estacionamento para 3 carros', 'Wi-Fi fibra 500 Mb', 'Kit praia e pranchas'],
        en: ['Private pool', '600 m² garden', 'AC in all bedrooms', 'Parking for 3 cars', '500 Mb fiber Wi-Fi', 'Beach & surf gear']
      }
    },
    {
      id: 'casa-luz',
      zone: 'marisol',
      image: 'assets/images/villa-marisol.svg',
      rate: 235,
      bedrooms: 3,
      guests: 6,
      title: {
        pt: 'Casa da Luz',
        en: 'Casa da Luz'
      },
      location: {
        pt: 'Marisol',
        en: 'Marisol'
      },
      badge: {
        pt: 'Exemplo · Portfólio',
        en: 'Sample · Portfolio'
      },
      description: {
        pt: 'Arquitetura luminosa de linhas simples com portadas do chão ao tecto abertas para a pérgola de madeira e piscina. Ideal para famílias e estadias de média duração com espaço dedicado de teletrabalho.',
        en: 'Sun-filled minimalist home with floor-to-ceiling sliding doors opening onto a timber pergola and pool. Ideal for families and mid-term stays with a dedicated remote-work desk.'
      },
      amenities: {
        pt: ['Piscina e deck em madeira', 'Escritório dedicado', 'Cozinha equipada', 'Lareira para inverno', 'Bicicletas disponíveis', 'Cabaz Margem Sul'],
        en: ['Pool & wooden deck', 'Dedicated workspace', 'Full kitchen', 'Winter fireplace', 'Bicycles available', 'Local welcome basket']
      }
    },
    {
      id: 'terraco-dunas',
      zone: 'caparica',
      image: 'assets/images/villa-caparica.svg',
      rate: 265,
      bedrooms: 3,
      guests: 6,
      title: {
        pt: 'Terraço das Dunas',
        en: 'Terraço das Dunas'
      },
      location: {
        pt: 'Charneca · Fonte da Telha',
        en: 'Charneca · Fonte da Telha'
      },
      badge: {
        pt: 'Exemplo · Portfólio',
        en: 'Sample · Portfolio'
      },
      description: {
        pt: 'Refúgio costeiro elevado com vista desafogada para o pinhal e pores-do-sol atlânticos. Pensada para surfistas, famílias e casais que procuram tranquilidade a poucos minutos da areia.',
        en: 'Elevated coastal retreat with open views over the pine forest and Atlantic sunsets. Designed for surfers, families, and couples seeking calm minutes from the sand.'
      },
      amenities: {
        pt: ['Terraço panorâmico', 'Chuveiro exterior quente', 'Suporte para pranchas', 'Jantar exterior p/ 8', 'AC e aquecimento', 'Check-in presencial'],
        en: ['Panoramic terrace', 'Warm outdoor shower', 'Surfboard rack', 'Outdoor dining for 8', 'AC & heating', 'In-person check-in']
      }
    }
  ];

  var PORTAL = {
    monthly: [
      { key: 'mar', pt: 'Mar', en: 'Mar', val: 1650, peak: false },
      { key: 'abr', pt: 'Abr', en: 'Apr', val: 2150, peak: false },
      { key: 'mai', pt: 'Mai', en: 'May', val: 2980, peak: false },
      { key: 'jun', pt: 'Jun', en: 'Jun', val: 4850, peak: true },
      { key: 'jul', pt: 'Jul', en: 'Jul', val: 6420, peak: true },
      { key: 'ago', pt: 'Ago', en: 'Aug', val: 7850, peak: true },
      { key: 'set', pt: 'Set', en: 'Sep', val: 4410, peak: true },
      { key: 'out', pt: 'Out', en: 'Oct', val: 2340, peak: false }
    ],
    inspections: [
      {
        date: { pt: '14 Ago', en: '14 Aug' },
        title: { pt: 'Check-out & Vistoria Fotográfica', en: 'Check-out & Photo Inspection' },
        desc: { pt: '18 fotos arquivadas · Sem danos registados · Inventário completo.', en: '18 photos archived · No damages found · Full inventory verified.' },
        status: 'ok',
        statusLabel: { pt: 'Aprovado', en: 'Approved' }
      },
      {
        date: { pt: '12 Ago', en: '12 Aug' },
        title: { pt: 'Manutenção de Piscina & pH', en: 'Pool Maintenance & pH Balance' },
        desc: { pt: 'Nível de cloro ajustado, filtro limpo e temperatura verificada (26 °C).', en: 'Chlorine adjusted, filter backwashed, water temperature checked (26 °C).' },
        status: 'done',
        statusLabel: { pt: 'Concluído', en: 'Completed' }
      },
      {
        date: { pt: '08 Ago', en: '08 Aug' },
        title: { pt: 'Substituição de Dobradiça no Portão', en: 'Garden Gate Hinge Adjustment' },
        desc: { pt: 'Intervenção preventiva feita pelo técnico local (35 € — pré-aprovado).', en: 'Preventive repair by local technician (€35 — pre-approved).' },
        status: 'done',
        statusLabel: { pt: 'Concluído', en: 'Completed' }
      },
      {
        date: { pt: '21 Ago', en: '21 Aug' },
        title: { pt: 'Limpeza Profunda & Roupa Nova', en: 'Deep Turnover & Fresh Linens' },
        desc: { pt: 'Equipa agendada entre 11h00 e 15h30 antes da próxima chegada.', en: 'Team scheduled 11:00–15:30 ahead of the next family check-in.' },
        status: 'progress',
        statusLabel: { pt: 'Agendado', en: 'Scheduled' }
      }
    ],
    // August sample calendar (starts Saturday = offset 5 assuming Mon-first grid)
    calendarOffset: 5,
    calendarDays: 31,
    defaultStatuses: {
      1: 'booked', 2: 'booked', 3: 'booked', 4: 'booked', 5: 'booked',
      6: 'clean',
      8: 'booked', 9: 'booked', 10: 'booked', 11: 'booked', 12: 'booked', 13: 'booked', 14: 'booked',
      15: 'clean',
      19: 'owner', 20: 'owner', 21: 'owner',
      22: 'booked', 23: 'booked', 24: 'booked', 25: 'booked', 26: 'booked', 27: 'booked', 28: 'booked',
      29: 'clean'
    }
  };

  var FAQS = [
    {
      q: {
        pt: 'Preciso de ter licença de Alojamento Local (AL) para trabalhar convosco?',
        en: 'Do I need a Short-Term Rental (AL) license to work with you?'
      },
      a: {
        pt: 'Para alugueres de férias (curta duração), sim — ajudamos a verificar se a sua moradia cumpre os requisitos atuais da Câmara Municipal de Almada e acompanhamos o processo. Caso a casa não tenha licença AL, podemos rentabilizá-la através de contratos de média duração (1 a 6 meses) ou cuidar dela o ano inteiro no plano Home Care.',
        en: 'For holiday lets (short-term), yes — we help verify whether your villa meets current Almada Municipality regulations and guide the process. If the property does not hold an AL license, we can rent it via mid-term contracts (1 to 6 months) or look after it year-round with our Home Care plan.'
      }
    },
    {
      q: {
        pt: 'Posso continuar a usar a minha casa quando quiser?',
        en: 'Can I still use my own house whenever I want?'
      },
      a: {
        pt: 'Claro que sim — a casa é sempre sua. Basta bloquear as datas no Portal do Proprietário (ou enviar-nos mensagem) para que nenhum hóspede possa reservar. Quando chegar, encontrará a casa arejada, limpa e preparada para si.',
        en: 'Of course — it is always your home. Simply block your preferred dates inside the Owner Portal (or message us) so no guest bookings overlap. When you arrive, the villa will be aired, cleaned, and ready for you.'
      }
    },
    {
      q: {
        pt: 'Como funcionam as limpezas e a roupa de cama e banho?',
        en: 'How do cleaning and bed/bath linens work?'
      },
      a: {
        pt: 'A taxa de limpeza é paga diretamente pelo hóspede, nunca sai da sua comissão. Trabalhamos com equipas locais de confiança e lavandaria profissional com lençóis e toalhas de padrão hoteleiro, sempre vistoriadas por nós antes de cada entrada.',
        en: 'The cleaning fee is paid directly by the guest and never deducted from your payout. We work with trusted local teams and professional laundry services providing hotel-grade linens, always inspected by us before every check-in.'
      }
    },
    {
      q: {
        pt: 'O que acontece se um hóspede estragar alguma coisa na casa?',
        en: 'What happens if a guest damages something in the villa?'
      },
      a: {
        pt: 'Fazemos vistoria fotográfica em cada saída e gerimos cauções ou reclamações através das plataformas (como o AirCover da Airbnb ou cauções diretas). Além disso, verificamos sempre que o seguro de responsabilidade civil e recheio está adequado.',
        en: 'We perform a photo inspection after every check-out and handle security deposits or damage claims through booking platforms (such as Airbnb AirCover or direct deposits). We also ensure proper liability and contents coverage is in place.'
      }
    },
    {
      q: {
        pt: 'Como e quando recebo o dinheiro e os relatórios?',
        en: 'How and when do I receive payouts and reports?'
      },
      a: {
        pt: 'Total transparência: o valor das reservas entra diretamente na conta bancária do proprietário ou é transferido mensalmente até ao dia 5, sempre acompanhado de um relatório detalhado com noites ocupadas, faturas, despesas de manutenção e fotos das vistorias.',
        en: 'Full transparency: booking payouts go directly to your bank account or are transferred monthly by the 5th, always accompanied by a detailed statement covering booked nights, invoices, maintenance costs, and inspection photos.'
      }
    },
    {
      q: {
        pt: 'Também tratam da piscina, do jardim e de pequenas reparações?',
        en: 'Do you also handle the pool, garden, and small repairs?'
      },
      a: {
        pt: 'Sim. Pequenos ajustes (lâmpadas, pilhas, calibragem de fechaduras, verificação de rega) fazem parte do nosso acompanhamento local. Para piscina, jardim ou reparações técnicas maiores, coordenamos fornecedores locais de confiança — só avançamos após o seu OK acima do valor pré-definido.',
        en: 'Yes. Minor fixes (bulbs, batteries, lock checks, irrigation checks) are part of our local care. For pool care, gardening, or larger technical work, we coordinate vetted local tradespeople — and never proceed above your pre-approved limit without your OK.'
      }
    }
  ];

  window.POENTE_DATA = {
    CONFIG: CONFIG,
    SIMULATOR: SIMULATOR,
    calculateEstimate: calculateEstimate,
    PROPERTIES: PROPERTIES,
    PORTAL: PORTAL,
    FAQS: FAQS
  };
})();
