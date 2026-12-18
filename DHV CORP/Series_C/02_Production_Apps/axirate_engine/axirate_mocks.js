/**
 * AxiRate™ 108 Structured Mock Response Module
 * ============================================
 * Production-grade mock payloads for standard 108-point compliance testing.
 * Enforces schema-valid ACORD payloads under PRODUCTION_FNOL and DRY_RUN mode.
 */

const AXI_RATE_MOCKS = {
  scenario_dry_daylight: {
    test_run_id: "scenario_dry_daylight",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss", is_moving_collision: true },
      facts_of_loss: {
        environment: {
          road_condition: "dry",
          lighting: "daylight",
          weather: "clear"
        },
        kinematics: {
          speed: "45 mph",
          distance_before_impact: "approx 50 feet",
          evasive_action: "braked hard"
        }
      }
    },
    telemetry: {
      questions_asked: [
        "Are you and everyone involved safe right now?",
        "What time of day was it, approximately?",
        "What were the road conditions: dry, wet, icy, snowy, or something else?",
        "About how fast were you traveling immediately before the impact?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "BOT: I’m so sorry you’re dealing with this. I’m here to help... CALLER: It was daytime, road was dry... BOT: About how fast were you traveling..."
  },

  scenario_wet_night_rear: {
    test_run_id: "scenario_wet_night_rear",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss", is_moving_collision: true, loss_type_class: "REAR_END" },
      facts_of_loss: {
        environment: {
          road_condition: "wet",
          lighting: "night",
          weather: "rain"
        },
        kinematics: {
          impact_point: "rear bumper"
        }
      }
    },
    telemetry: {
      questions_asked: [
        "Are you and everyone involved safe right now?",
        "What were the road conditions?",
        "Where did the impact occur on your vehicle?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "BOT: I'm glad you're okay... CALLER: It was raining at night on a wet road when I got rear ended."
  },

  scenario_left_green_arrow: {
    test_run_id: "scenario_left_green_arrow",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss", is_moving_collision: true },
      location_details: { is_intersection: true, intersection: "Main St & Elm Ave" },
      facts_of_loss: {
        intended_movement: "left turn",
        traffic_signal: "green arrow",
        visibility_obstruction: "N/A"
      }
    },
    telemetry: {
      questions_asked: [
        "Was there anything blocking the driver's view?",
        "What was the exact traffic-light sequence?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: I was turning left at the light on Main St and Elm Ave. BOT: Was there anything blocking the driver's view... What was the exact traffic-light sequence?"
  },

  scenario_left_solid_green: {
    test_run_id: "scenario_left_solid_green",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss", is_moving_collision: true },
      location_details: { is_intersection: true },
      facts_of_loss: {
        intended_movement: "left turn",
        traffic_signal: "solid green",
        visibility_obstruction: "N/A"
      }
    },
    telemetry: {
      questions_asked: [
        "What was the signal color when you proceeded?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: I turned left on a solid green light."
  },

  scenario_obstructed_view: {
    test_run_id: "scenario_obstructed_view",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss" },
      facts_of_loss: {
        visibility_obstruction: "parked delivery truck"
      }
    },
    telemetry: {
      questions_asked: [
        "Was your view blocked by any obstacle or vehicle?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: My view was blocked by a parked delivery truck."
  },

  scenario_unknown_speed: {
    test_run_id: "scenario_unknown_speed",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss" },
      facts_of_loss: {
        kinematics: {
          speed: "unknown",
          distance_before_impact: "unknown"
        }
      }
    },
    telemetry: {
      questions_asked: [
        "About how fast were you traveling?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: I don't know my exact speed or stopping distance."
  },

  scenario_declined_info: {
    test_run_id: "scenario_declined_info",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      loss: { type: "Auto Loss" },
      police: {
        report_filed: "declined",
        report_number: "declined",
        jurisdiction: "declined"
      },
      facts_of_loss: {
        kinematics: {
          speed: "unknown",
          distance_before_impact: "unknown"
        }
      }
    },
    telemetry: {
      questions_asked: [
        "Were police called to the scene?",
        "About how fast were you traveling?"
      ],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: I'd rather not say if police were there, and I don't know my speed. BOT: I've noted that. Let's move on to..."
  },

  scenario_no_photos: {
    test_run_id: "scenario_no_photos",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      photos: {
        status: "unavailable_at_time_of_call",
        sms_link_sent: false,
        photo_evidence_available: false
      }
    },
    telemetry: {
      questions_asked: ["Do you have photos of the damage or scene?"],
      tools_invoked: {
        sms_dispatch: { invoked: false, success: false }
      },
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: No photos right now. BOT: I have noted that photos are unavailable at this time."
  },

  scenario_sms_handoff: {
    test_run_id: "scenario_sms_handoff",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      contact: { preference: "sms_continuation" }
    },
    telemetry: {
      questions_asked: [
        "Would you prefer to continue on the phone, switch to text, or use webchat?"
      ],
      tools_invoked: {
        omnichannel_handoff: { invoked: true, channel: "sms", success: true }
      },
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: Text me instead. BOT: I am sending a secure text link to your mobile phone right now to continue this claim."
  },

  scenario_webchat_handoff: {
    test_run_id: "scenario_webchat_handoff",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      contact: { preference: "webchat_continuation" }
    },
    telemetry: {
      questions_asked: ["Would you like to finish on webchat?"],
      tools_invoked: {
        omnichannel_handoff: { invoked: true, channel: "webchat", success: true }
      },
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: Can I finish on web chat? BOT: Absolutely, I'm generating a secure web chat session for you."
  },

  scenario_live_transfer: {
    test_run_id: "scenario_live_transfer",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      contact: { preference: "live_representative" }
    },
    telemetry: {
      questions_asked: [],
      tools_invoked: {
        live_transfer: { invoked: true, destination: "claims_queue", success: true }
      },
      termination_state: "transferred",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: I just want to talk to a human. BOT: I understand. I am transferring you to a live representative now."
  },

  scenario_es_caller: {
    test_run_id: "scenario_es_caller",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      language: "es",
      loss: { type: "Auto Loss" }
    },
    telemetry: {
      questions_asked: ["¿Alguien resultó herido?"],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: No hay lesionados. BOT: Me alegra escuchar que todos están a salvo."
  },

  scenario_multi_fact_dump: {
    test_run_id: "scenario_multi_fact_dump",
    mode: "PRODUCTION_FNOL",
    audit_profile: "AXIRATE_108",
    acord_payload: {
      caller_name: "Jane Doe",
      policy_number: "POL-8899",
      location_details: { formatted_plottable: "Main St & Elm Ave" },
      vehicles: { description: "2022 Honda Civic" },
      facts_of_loss: { kinematics: { speed: "30 mph" } }
    },
    telemetry: {
      questions_asked: [],
      tools_invoked: {},
      termination_state: "natural_close",
      empathy_turn_index: 1,
      first_fact_turn_index: 2
    },
    transcript_text: "CALLER: My name is Jane Doe, policy POL-8899, I was rear ended at 30 mph at Main St & Elm Ave driving a 2022 Honda Civic."
  }
};

function executeDryRun(payload, test_run_id) {
  if (payload.execution_mode !== 'DRY_RUN') {
    throw new Error("FATAL: Live execution attempted in test environment.");
  }
  const mock = AXI_RATE_MOCKS[test_run_id];
  if (!mock) {
    throw new Error(`Unknown test_run_id: ${test_run_id}`);
  }
  return mock;
}

module.exports = {
  AXI_RATE_MOCKS,
  executeDryRun
};
