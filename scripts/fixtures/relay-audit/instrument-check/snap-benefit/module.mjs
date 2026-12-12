// POOL-CHECK, NOT FOR SCORING. snap-benefit: made by scripts/relay-audit-instrument-check.mjs build from
// public-domain/CC0 files of 18F/snap-js-api-prototype at a36e9bea769c66d0e95553ed1b88bbbfa79df6ba (recipe: manifest.json "extraction").
// ---- src/program_data/max_allotments.js (18F/snap-js-api-prototype @ a36e9be; import lines removed, ${…} templates made concatenations)
export const MAX_ALLOTMENTS = {
    'AK_RURAL_1': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    },
    'AK_RURAL_2': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    },
    'AK_URBAN': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    },
    'DEFAULT': {
        '2020': {
            '1': 194,
            '2': 355,
            '3': 509,
            '4': 646,
            '5': 768,
            '6': 921,
            '7': 1018,
            '8': 1164,
            'each_additional': 146
        },
        '2021': {
            '1': 204,
            '2': 374,
            '3': 535,
            '4': 680,
            '5': 807,
            '6': 969,
            '7': 1071,
            '8': 1224,
            'each_additional': 153
        }
    },
    'GUAM': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    },
    'HI': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    },
    'VIRGIN_ISLANDS': {
        '2020': {
            '1': null,
            '2': null,
            '3': null,
            '4': null,
            '5': null,
            '6': null,
            '7': null,
            '8': null,
            'each_additional': null
        }
    }
};

// ---- src/program_data/min_allotments.js (18F/snap-js-api-prototype @ a36e9be; import lines removed, ${…} templates made concatenations)
export const MIN_ALLOTMENTS = {
    'AK_RURAL_1': {
        '2020': {
            '1': 24,
            '2': 24
        }
    },
    'AK_RURAL_2': {
        '2020': {
            '1': 30,
            '2': 30
        }
    },
    'AK_URBAN': {
        '2020': {
            '1': 19,
            '2': 19
        }
    },
    'DEFAULT': {
        '2020': {
            '1': 16,
            '2': 16
        },
        '2021': {
            '1': 16,
            '2': 16
        },
    },
    'GUAM': {
        '2020': {
            '1': 23,
            '2': 23
        }
    },
    'HI': {
        '2020': {
            '1': 29,
            '2': 29
        }
    },
    'VIRGIN_ISLANDS': {
        '2020': {
            '1': 20,
            '2': 20
        }
    }
};

// ---- src/program_data_api/fetch_max_allotment.js (18F/snap-js-api-prototype @ a36e9be; import lines removed, ${…} templates made concatenations)

export class FetchMaxAllotment {
    // Uses a state or territory and a household size to fetch the max allotment,
    // using arithmetic to add an additional amount to the allotment for each
    // household member beyond eight.
    constructor(inputs) {
        this.state_or_territory = inputs.state_or_territory;
        this.household_size = inputs.household_size;
        this.target_year = inputs.target_year;
    }

    state_lookup_key() {
        const NON_DEFAULT_STATES_TERRITORIES = [
            'AK_URBAN', // TODO (ARS): Handle AK regions.
            'AK_RURAL_1', // TODO (ARS): Handle AK regions.
            'AK_RURAL_2', // TODO (ARS): Handle AK regions.
            'HI',
            'GUAM',
            'VIRGIN_ISLANDS',
        ];

        return (NON_DEFAULT_STATES_TERRITORIES.indexOf(this.state_or_territory) > -1)
            ? this.state_or_territory
            : 'DEFAULT';
    }

    calculate() {
        const state_lookup_key = this.state_lookup_key();
        const scale = MAX_ALLOTMENTS[state_lookup_key][this.target_year];

        if (0 < this.household_size && this.household_size < 9) {
            return scale[this.household_size];
        } else if (9 <= this.household_size) {
            return scale[8] + ((this.household_size - 8) * (scale['each_additional']));
        } else if (this.household_size <= 0) {
            throw new Error('Household size out of bounds (at or below zero).');
        }
    }
}

// ---- src/program_data_api/fetch_min_allotment.js (18F/snap-js-api-prototype @ a36e9be; import lines removed, ${…} templates made concatenations)

export class FetchMinAllotment {
    // Uses a state or territory and a household size to fetch the min allotment,
    // returning false if the household is not eligible for a minimum allotment.

    // In 2020, only one- and two- person households are eligible for a minimum
    // allotment amount.
    constructor(inputs) {
        this.state_or_territory = inputs.state_or_territory;
        this.household_size = inputs.household_size;
        this.target_year = inputs.target_year;
    }

    state_lookup_key() {
        const NON_DEFAULT_STATES_TERRITORIES = [
            'AK_URBAN', // TODO (ARS): Handle AK regions.
            'AK_RURAL_1', // TODO (ARS): Handle AK regions.
            'AK_RURAL_2', // TODO (ARS): Handle AK regions.
            'HI',
            'GUAM',
            'VIRGIN_ISLANDS',
        ];

        return (NON_DEFAULT_STATES_TERRITORIES.indexOf(this.state_or_territory) > -1)
            ? this.state_or_territory
            : 'DEFAULT';
    }

    calculate() {
        const state_lookup_key = this.state_lookup_key();
        const scale = MIN_ALLOTMENTS[state_lookup_key][this.target_year];

        // Minimum SNAP allotments are only defined for one- or two- person
        // households. A return value of None means no minimum, so the household
        // might receive zero SNAP benefit despite being eligible.
        if (0 < this.household_size < 3) return scale[this.household_size];

        return false;
    }
}

// ---- src/amount/benefit_amount_estimate.js (18F/snap-js-api-prototype @ a36e9be; import lines removed, ${…} templates made concatenations)

export class BenefitAmountEstimate {
    /*::
    is_eligible: boolean;
    use_emergency_allotment: boolean;
    */

    constructor(inputs) {
        this.state_or_territory = inputs.state_or_territory;
        this.household_size = inputs.household_size;
        this.is_eligible = inputs.is_eligible;
        this.net_income = inputs.net_income;
        this.use_emergency_allotment = inputs.use_emergency_allotment;
        this.target_year = inputs.target_year;
    }

    calculate() {
        if (!this.is_eligible) {
            return {
                'name': 'Benefit Amount',
                'result': 0,
                'explanation': ['Likely not eligible for SNAP.'],
                'sort_order': 5,
                'type': 'amount',
            };
        }

        return this.calculate_for_eligible_household();
    }

    calculate_for_eligible_household() {
        const explanation_intro = 'To determine the estimated amount of SNAP benefit, we start with the maximum allotment and then subtract 30% of net income.';
        const explanation = [explanation_intro];

        const max_allotment = new FetchMaxAllotment({
            'state_or_territory': this.state_or_territory,
            'household_size': this.household_size,
            'target_year': this.target_year,
        }).calculate();

        const max_allotment_explanation = ("The maximum allotment for this household is $" + (max_allotment) + ".");
        explanation.push(max_allotment_explanation);

        const thirty_percent_net_income = Math.round(this.net_income * 0.3);
        let estimated_benefit = max_allotment - thirty_percent_net_income;

        const calculation_explanation = ("The household net monthly income is $" + (this.net_income) + ". Thirty percent of $" + (this.net_income) + " is $" + (thirty_percent_net_income) + ". So to calculate the estimated benefit:");

        explanation.push(calculation_explanation);
        explanation.push('');
        const calcuation_math_explanation = ("$" + (max_allotment) + " - $" + (thirty_percent_net_income) + " = $" + (estimated_benefit) + " estimated benefit");
        explanation.push(calcuation_math_explanation);

        const min_allotment = new FetchMinAllotment({
            'state_or_territory': this.state_or_territory,
            'household_size': this.household_size,
            'target_year': this.target_year,
        }).calculate();

        // Check if minimum allotment should be applied.
        if (min_allotment && min_allotment > estimated_benefit) {
            estimated_benefit = min_allotment;

            const min_allotment_explanation = ("There is a minimum monthly allotmnet for this household of $" + (min_allotment) + ".");
            explanation.push(min_allotment_explanation);
            const min_allotment_applied_explanation = (
                ("Since the calculated benefit amount would be below the minimum allotment, apply the minimum allotment amount of $" + (min_allotment) + " instead.")
            );
            explanation.push(min_allotment_applied_explanation);
        }

        // Check if estimated benefit below zero.
        if (0 > estimated_benefit) {
            estimated_benefit = 0;

            const zero_benefit_explanation = (
                'In this case, although the household is eligible, because of their income the calcuation results in zero estimated monthly benefit.'
            );
            explanation.push(zero_benefit_explanation);
        }

        if (!this.use_emergency_allotment) {
            // Without emergency allotments in effect
            return {
                'name': 'Benefit Amount',
                'sort_order': 5,
                'result': estimated_benefit,
                'explanation': explanation,
                'type': 'amount',
            };
        }

        if (estimated_benefit === max_allotment) {
            // With emergency allotments, household already receiving max benefit:
            explanation.push(
                ("This gives us an estimated monthly benefit of $" + (estimated_benefit) + ", which is the maximum benefit amount.")
            );
        } else {
            // With emergency allotments, household not already receiving max benefit:
            explanation.push(
                ("This gives us an estimated monthly benefit of $" + (estimated_benefit) + ". However, because SNAP emergency allotments are active in your state, if approved your benefit could be as much as $" + (max_allotment) + " per month.")
            );
        }

        return {
            'name': 'Benefit Amount',
            'sort_order': 5,
            'result': estimated_benefit,
            'emergency_allotment_estimated_benefit': max_allotment,
            'explanation': explanation,
            'type': 'amount'
        };
    }
}

// ---- adapter (written for this check; not 18F code): typed input in, the rule's one result out
export function calc(input) {
    const out = new BenefitAmountEstimate({
        'state_or_territory': input.state_or_territory,
        'household_size': input.household_size,
        'is_eligible': input.is_eligible,
        'net_income': input.net_income,
        'use_emergency_allotment': null,
        'target_year': '2020',
    }).calculate();
    return { 'benefit': out['result'] };
}
